/**
 * @file features/dashboard/schedule-generator/autoFixEngine.js
 * @module dashboard/schedule-generator/autoFixEngine
 * @description Automated conflict resolution strategy generator used by the 60-pass Auto-Fix engine.
 */

import {
  getSubjectsForSection,
  extractDaysFromLevelConfig,
  getSectionDayMaxPeriod,
  isSlotValidForSection,
  isDynamicLastPeriodSubject,
  isPlacementLockedSubject,
  getDynamicLastPeriodInfo,
  isTeacherEligible,
  getTeacherRestrictedPeriods,
  matchesRestrictedPeriod,
  matchesUnavailablePeriod,
  getAllPlacementRules,
  findPlacementRuleForSubject,
  getExactLockedSlotsForSubject,
  isSubjectRestrictedForSlot,
  collectAssignmentTeacherIds,
  computeDynamicLastPlacementPlan,
  buildTeacherBusyMap,
  parseBoundedNumber,
  createCellKey,
  splitCellKey,
  formatConflictSectionName,
  formatPeriodOrdinalLabel,
  formatDayPeriodOrdinalLabel,
  formatSubjectDisplayName
} from "./scheduleHelpers";
import { extractBellInfoFromLevelConfig } from "../../../utils/bellScheduleMath";
import { computeUnifiedTeacherLoads } from "../../../utils/teacherWorkloadEngine";


// ============================================================================
// AUTOMATED CONFLICT RESOLUTION STRATEGIES
// ============================================================================
/**
 * Computes ranked single-step and fallback repair mutations for a detected conflict.
 */
export function getConflictResolutions({
  conflict,
  conflictDetail,
  index,
  optionIndex = 0,
  sections,
  slots,
  subjects,
  activeTeachers,
  facultyById,
  subjectsById,
  slotsById,
  sectionsById,
  config,
  scheduleType,
  schedule,
  cellEditorDrafts,
}) {
  const currentAssignments = { ...(schedule?.assignments || {}) };
  const currentDrafts = { ...(cellEditorDrafts || {}) };
  const cellKeys = Array.isArray(conflictDetail?.cellKeys) ? conflictDetail.cellKeys : [];
  const message = String(conflict || conflictDetail?.message || "");

  const options = [];
  let category = "Schedule Conflict";
  let severity = "critical";

  const busyMap = buildTeacherBusyMap(currentAssignments, sectionsById, slotsById);
  const { byId: liveTeacherLoadMap } = computeUnifiedTeacherLoads({
    facultyList: activeTeachers,
    assignments: currentAssignments,
    subjectsMap: subjectsById,
    jhsBellInfo: extractBellInfoFromLevelConfig(config?.jhs || {}, "jhs"),
    shsBellInfo: extractBellInfoFromLevelConfig(config?.shs || {}, "shs"),
  });

  const rankSubstituteCandidates = (rawList) =>
    rawList.slice().sort((a, b) => {
      const rowA = liveTeacherLoadMap.get(String(a.id));
      const rowB = liveTeacherLoadMap.get(String(b.id));
      const capA = rowA?.maxTeachingContactHours || 30;
      const capB = rowB?.maxTeachingContactHours || 30;
      const hrsA = rowA?.totalHours || 0;
      const hrsB = rowB?.totalHours || 0;
      const overA = hrsA + 1 > capA ? 1 : 0;
      const overB = hrsB + 1 > capB ? 1 : 0;
      if (overA !== overB) return overA - overB;
      const ratioA = hrsA / Math.max(1, capA);
      const ratioB = hrsB / Math.max(1, capB);
      if (Math.abs(ratioA - ratioB) > 0.01) return ratioA - ratioB;
      return hrsA - hrsB;
    });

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

  // 1. TEACHER MULTIPLE-BOOKING / DOUBLE-BOOKING
  const isMultipleBooking =
    message.includes("double-booked") ||
    message.includes("triple-booked") ||
    message.includes("multiple-booked") ||
    message.includes("booked at");

  if (isMultipleBooking) {
    category = "Teacher Double-Booking";
    severity = "critical";

    cellKeys.forEach((cellKey) => {
      const [secId, slotId] = splitCellKey(cellKey);
      const section = sectionsById.get(secId);
      const slot = slotsById.get(slotId);
      const asgn = currentDrafts[cellKey] || currentAssignments[cellKey];
      const subject = asgn?.subjectId ? subjectsById.get(asgn.subjectId) : null;
      const currentTeacher = asgn?.teacherId ? facultyById.get(asgn.teacherId) : null;

      if (!section || !slot || !subject || !currentTeacher) return;

      // Option A: Substitute with another qualified teacher for this section (load-cap aware ranking)
      const rawCandidates = activeTeachers.filter(
        (t) =>
          t.id !== currentTeacher.id &&
          isTeacherEligible({
            teacher: t,
            subject,
            section,
            slot,
            constraints: config?.constraints,
            teacherBusyBySlot: busyMap,
            excludedSectionId: section.id,
          })
      );
      const candidates = rankSubstituteCandidates(rawCandidates);

      candidates.slice(0, 2).forEach((cand) => {
        const loadRow = liveTeacherLoadMap.get(String(cand.id));
        const loadSuffix = loadRow ? ` (${loadRow.totalHours}/${loadRow.maxTeachingContactHours}h)` : "";
        options.push({
          label: `Substitute with ${cand.name}${loadSuffix}`,
          description: `Assign ${cand.name} to teach ${formatSubjectDisplayName(subject)} for ${section.name} at ${formatDayPeriodOrdinalLabel(slot)}.`,
          apply: () => {
            const nextAssignments = {
              ...currentAssignments,
              [cellKey]: { subjectId: subject.id, teacherId: cand.id, source: "conflict-fix", updatedAt: new Date().toISOString() },
            };
            const nextDrafts = { ...currentDrafts, [cellKey]: { subjectId: subject.id, teacherId: cand.id } };
            return { nextAssignments, nextDrafts };
          },
        });
      });

      // Option B: Move this section's subject to an open slot where currentTeacher is free
      const placementRules1 = getAllPlacementRules(config, scheduleType);
      const isSubjDynLast = isDynamicLastPeriodSubject(subject, placementRules1);
      const validSlots = slots.filter((s) => isSlotValidForSection(section, s, scheduleType, config));
      const openSlots = validSlots.filter((s) => {
        const ck = createCellKey(section.id, s.id);
        if (currentAssignments[ck] || busyMap.get(currentTeacher.id)?.has(s.id)) return false;
        if (
          isSubjectRestrictedForSlot(subject, s, config?.constraints, config, scheduleType, {
            section,
            assignments: currentAssignments,
            slotsById,
            subjectsById,
            excludeCellKey: cellKey,
          })
        ) {
          return false;
        }
        if (!isSubjDynLast) {
          const targetLastInfo = getDynamicLastPeriodInfo({
            sectionId: section.id,
            day: s.day,
            assignments: currentAssignments,
            slotsById,
            subjectsById,
            placementRules: placementRules1,
            excludeCellKey: cellKey,
            dayMaxPeriod: getSectionDayMaxPeriod(section, s.day, scheduleType, config, s),
          });
          if (targetLastInfo.otherLastPeriods.length > 0 && Number(s.period || 0) >= Math.min(...targetLastInfo.otherLastPeriods)) {
            return false;
          }
        }
        return true;
      });

      openSlots.slice(0, 2).forEach((openSlot) => {
        options.push({
          label: `Move class to ${formatDayPeriodOrdinalLabel(openSlot)}`,
          description: `Relocate ${formatSubjectDisplayName(subject)} for ${section.name} to ${formatDayPeriodOrdinalLabel(openSlot)} where ${currentTeacher.name} is free.`,
          apply: () => {
            const targetKey = createCellKey(section.id, openSlot.id);
            const nextAssignments = { ...currentAssignments };
            delete nextAssignments[cellKey];
            nextAssignments[targetKey] = { subjectId: subject.id, teacherId: currentTeacher.id, source: "conflict-fix", updatedAt: new Date().toISOString() };
            const nextDrafts = { ...currentDrafts };
            delete nextDrafts[cellKey];
            nextDrafts[targetKey] = { subjectId: subject.id, teacherId: currentTeacher.id };
            return { nextAssignments, nextDrafts };
          },
        });
      });

      // Option C: Intra-section swap with another period in this section
      const otherSectionCells = Object.keys(currentAssignments).filter(
        (ck) => splitCellKey(ck)[0] === section.id && ck !== cellKey
      );

      for (const otherCk of otherSectionCells.slice(0, 6)) {
        if (isSubjDynLast) break;
        const [, otherSlotId] = splitCellKey(otherCk);
        const otherSlot = slotsById.get(otherSlotId);
        const otherAsgn = currentDrafts[otherCk] || currentAssignments[otherCk];
        const otherSubj = otherAsgn?.subjectId ? subjectsById.get(otherAsgn.subjectId) : null;
        const otherTeacher = otherAsgn?.teacherId ? facultyById.get(otherAsgn.teacherId) : null;

        if (!otherSlot || !otherSubj || !otherTeacher) continue;
        if (otherSubj.id === subject.id) continue;
        if (isPlacementLockedSubject(otherSubj, placementRules1)) continue;
        if (
          isSubjectRestrictedForSlot(subject, otherSlot, config?.constraints, config, scheduleType, {
            section,
            assignments: currentAssignments,
            slotsById,
            subjectsById,
            excludeCellKey: otherCk,
          })
        ) continue;
        if (
          isSubjectRestrictedForSlot(otherSubj, slot, config?.constraints, config, scheduleType, {
            section,
            assignments: currentAssignments,
            slotsById,
            subjectsById,
            excludeCellKey: cellKey,
          })
        ) continue;

        if (otherSlot.day !== slot.day) {
          const slotLastInfo = getDynamicLastPeriodInfo({
            sectionId: section.id,
            day: slot.day,
            assignments: currentAssignments,
            slotsById,
            subjectsById,
            placementRules: placementRules1,
            excludeCellKey: cellKey,
            dayMaxPeriod: getSectionDayMaxPeriod(section, slot.day, scheduleType, config, slot),
          });
          const otherLastInfo = getDynamicLastPeriodInfo({
            sectionId: section.id,
            day: otherSlot.day,
            assignments: currentAssignments,
            slotsById,
            subjectsById,
            placementRules: placementRules1,
            excludeCellKey: otherCk,
            dayMaxPeriod: getSectionDayMaxPeriod(section, otherSlot.day, scheduleType, config, otherSlot),
          });
          if (slotLastInfo.otherLastPeriods.length > 0 && Number(slot.period || 0) >= Math.min(...slotLastInfo.otherLastPeriods)) continue;
          if (otherLastInfo.otherLastPeriods.length > 0 && Number(otherSlot.period || 0) >= Math.min(...otherLastInfo.otherLastPeriods)) continue;
        }

        const curTeacherFreeAtOther = isTeacherEligible({ teacher: currentTeacher, subject, section, slot: otherSlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: section.id });
        const otherTeacherFreeAtCur = isTeacherEligible({ teacher: otherTeacher, subject: otherSubj, section, slot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: section.id });

        if (curTeacherFreeAtOther && otherTeacherFreeAtCur) {
          options.push({
            label: `Swap with ${formatSubjectDisplayName(otherSubj)} (${formatDayPeriodOrdinalLabel(otherSlot)})`,
            description: `Swap periods within ${section.name}: move ${formatSubjectDisplayName(subject)} to ${formatDayPeriodOrdinalLabel(otherSlot)} and ${formatSubjectDisplayName(otherSubj)} to ${formatDayPeriodOrdinalLabel(slot)}.`,
            apply: () => {
              const nextAssignments = {
                ...currentAssignments,
                [cellKey]: { subjectId: otherSubj.id, teacherId: otherTeacher.id, source: "conflict-fix", updatedAt: new Date().toISOString() },
                [otherCk]: { subjectId: subject.id, teacherId: currentTeacher.id, source: "conflict-fix", updatedAt: new Date().toISOString() },
              };
              const nextDrafts = {
                ...currentDrafts,
                [cellKey]: { subjectId: otherSubj.id, teacherId: otherTeacher.id },
                [otherCk]: { subjectId: subject.id, teacherId: currentTeacher.id },
              };
              return { nextAssignments, nextDrafts };
            },
          });
          break;
        }
      }
    });

    if (cellKeys.length > 0) {
      const fallbackKey = cellKeys[cellKeys.length - 1];
      const [fSecId, fSlotId] = splitCellKey(fallbackKey);
      const fSec = sectionsById.get(fSecId);
      const fSlot = slotsById.get(fSlotId);
      options.push({
        label: `Unassign ${fSec?.name || 'Section'} at ${fSlot ? formatDayPeriodOrdinalLabel(fSlot) : 'this slot'}`,
        description: `Clear this cell to immediately eliminate the clash and reschedule cleanly.`,
        apply: () => {
          const nextAssignments = { ...currentAssignments };
          delete nextAssignments[fallbackKey];
          const nextDrafts = { ...currentDrafts };
          delete nextDrafts[fallbackKey];
          return { nextAssignments, nextDrafts };
        },
      });
    }
  }

  // 2. UNDER-SCHEDULED SUBJECT (Missing required recurring daily periods)
  else if (message.includes("required recurring daily period")) {
    category = "Missing Weekly Period";
    severity = "critical";

    const match = message.match(/^(.*?):\s*(.*?)\s+has\s+(\d+)\s+of\s+(\d+)\s+required recurring daily period/i);
    let targetSection = null;
    let targetSubject = null;
    let requiredCount = 0;

    if (match) {
      const secLabel = match[1].trim();
      const subLabel = match[2].trim();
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

    if (targetSection && targetSubject) {
      const sectionCellKeys = Object.keys(currentAssignments).filter((ck) => splitCellKey(ck)[0] === targetSection.id);
      const levelConfig = scheduleType === "jhs" ? config?.jhs : config?.shs;
      const activeDaysList = extractDaysFromLevelConfig(levelConfig)?.daySequence || [];
      const totalDaysCount = activeDaysList.length || 5;
      const isDouble = Boolean(targetSubject.isDoublePeriod);
      const maxPerDay = isDouble ? 2 : (requiredCount > totalDaysCount ? Math.ceil(requiredCount / totalDaysCount) : 1);

      const validSlots = slots.filter((s) => isSlotValidForSection(targetSection, s, scheduleType, config));
      const emptySlots = validSlots.filter((s) => !currentAssignments[createCellKey(targetSection.id, s.id)]);

      let assignedTeacher = null;
      sectionCellKeys.forEach((ck) => {
        const a = currentAssignments[ck];
        if (a?.subjectId === targetSubject.id && a?.teacherId) {
          assignedTeacher = facultyById.get(a.teacherId);
        }
      });

      const candidateSlots = emptySlots.filter((slot) => {
        const day = slot.day || "Monday";
        const currentDayCount = sectionCellKeys.filter((ck) => {
          const [, sId] = splitCellKey(ck);
          const s = slotsById.get(sId);
          if (s?.day !== day) return false;
          const a = currentDrafts[ck] || currentAssignments[ck];
          return a?.subjectId === targetSubject.id;
        }).length;
        if (currentDayCount >= maxPerDay) return false;
        if (isSubjectRestrictedForSlot(targetSubject, slot, config?.constraints, config, scheduleType)) return false;
        return true;
      });

      for (const emptySlot of candidateSlots) {
        let teacher = assignedTeacher && isTeacherEligible({ teacher: assignedTeacher, subject: targetSubject, section: targetSection, slot: emptySlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: targetSection.id }) ? assignedTeacher : null;
        if (!teacher) {
          teacher = activeTeachers.find((t) => isTeacherEligible({ teacher: t, subject: targetSubject, section: targetSection, slot: emptySlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: targetSection.id }));
        }

        if (teacher) {
          options.push({
            label: `Schedule in open slot (${formatDayPeriodOrdinalLabel(emptySlot)})`,
            description: `Assign ${formatSubjectDisplayName(targetSubject)} with ${teacher.name} into ${formatDayPeriodOrdinalLabel(emptySlot)}.`,
            apply: () => {
              const newKey = createCellKey(targetSection.id, emptySlot.id);
              const nextAssignments = { ...currentAssignments, [newKey]: { subjectId: targetSubject.id, teacherId: teacher.id, source: "conflict-fix", updatedAt: new Date().toISOString() } };
              const nextDrafts = { ...currentDrafts, [newKey]: { subjectId: targetSubject.id, teacherId: teacher.id } };
              return { nextAssignments, nextDrafts };
            },
          });
          if (options.length >= 2) break;
        }
      }

      // If no direct open slot is allowed (e.g. targetSubject is locked to Last Period which is currently occupied by another flexible subject),
      // offer an Intra-Section Relocation fix that shifts the occupying flexible subject to an open slot and places targetSubject in its locked slot!
      if (options.length === 0 && emptySlots.length > 0) {
        const allPlacementRules = getAllPlacementRules(config, scheduleType);
        for (const occupiedKey of sectionCellKeys) {
          const [, occSlotId] = splitCellKey(occupiedKey);
          const occSlot = slotsById.get(occSlotId);
          if (!occSlot) continue;
          const occAssign = currentDrafts[occupiedKey] || currentAssignments[occupiedKey];
          if (!occAssign || occAssign.subjectId === targetSubject.id) continue;

          const occSubject = subjectsById.get(occAssign.subjectId);
          if (!occSubject) continue;

          const rule = findPlacementRuleForSubject(occSubject, allPlacementRules);
          if (rule || (occSubject.preferredDay && occSubject.preferredDay !== "any") || (occSubject.preferredPeriodSlot && occSubject.preferredPeriodSlot !== "any")) {
            continue;
          }

          if (isSubjectRestrictedForSlot(targetSubject, occSlot, config?.constraints, config, scheduleType)) continue;

          const occDay = occSlot.day || "Monday";
          const currentDayCount = sectionCellKeys.filter((ck) => {
            if (ck === occupiedKey) return false;
            const [, sId] = splitCellKey(ck);
            const s = slotsById.get(sId);
            if (s?.day !== occDay) return false;
            const a = currentDrafts[ck] || currentAssignments[ck];
            return a?.subjectId === targetSubject.id;
          }).length;
          if (currentDayCount >= maxPerDay) continue;

          for (const emptySlot of emptySlots) {
            if (emptySlot.id === occSlot.id) continue;
            if (isSubjectRestrictedForSlot(occSubject, emptySlot, config?.constraints, config, scheduleType)) continue;

            const emptyDay = emptySlot.day || "Monday";
            const occClassesPerWeek = parseBoundedNumber(occSubject?.classesPerWeek, 1, 12, 4);
            const occMaxPerDay = occSubject.isDoublePeriod ? 2 : (occClassesPerWeek > totalDaysCount ? Math.ceil(occClassesPerWeek / totalDaysCount) : 1);
            const occCountOnEmptyDay = sectionCellKeys.filter((ck) => {
              if (ck === occupiedKey) return false;
              const [, sId] = splitCellKey(ck);
              const s = slotsById.get(sId);
              if (s?.day !== emptyDay) return false;
              const a = currentDrafts[ck] || currentAssignments[ck];
              return a?.subjectId === occSubject.id;
            }).length;
            if (occCountOnEmptyDay >= occMaxPerDay) continue;

            let occTeacher = facultyById.get(occAssign.teacherId);
            if (!occTeacher || !isTeacherEligible({ teacher: occTeacher, subject: occSubject, section: targetSection, slot: emptySlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: targetSection.id })) {
              occTeacher = activeTeachers.find((t) => isTeacherEligible({ teacher: t, subject: occSubject, section: targetSection, slot: emptySlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: targetSection.id }));
            }
            if (!occTeacher) continue;

            const tempAssignments = { ...currentAssignments };
            delete tempAssignments[occupiedKey];
            const tempBusyMap = buildTeacherBusyMap(tempAssignments, sectionsById, slotsById);

            let targetTeacher = assignedTeacher && isTeacherEligible({ teacher: assignedTeacher, subject: targetSubject, section: targetSection, slot: occSlot, constraints: config?.constraints, teacherBusyBySlot: tempBusyMap, excludedSectionId: targetSection.id }) ? assignedTeacher : null;
            if (!targetTeacher) {
              targetTeacher = activeTeachers.find((t) => isTeacherEligible({ teacher: t, subject: targetSubject, section: targetSection, slot: occSlot, constraints: config?.constraints, teacherBusyBySlot: tempBusyMap, excludedSectionId: targetSection.id }));
            }
            if (!targetTeacher) continue;

            const emptyCellKey = createCellKey(targetSection.id, emptySlot.id);
            options.push({
              label: `Relocate ${formatSubjectDisplayName(occSubject)} (${formatDayPeriodOrdinalLabel(occSlot)} → ${formatDayPeriodOrdinalLabel(emptySlot)})`,
              description: `Move ${formatSubjectDisplayName(occSubject)} to open ${formatDayPeriodOrdinalLabel(emptySlot)} and schedule ${formatSubjectDisplayName(targetSubject)} (${targetTeacher.name}) at ${formatDayPeriodOrdinalLabel(occSlot)}.`,
              apply: () => {
                const nextAssignments = {
                  ...currentAssignments,
                  [emptyCellKey]: { subjectId: occSubject.id, teacherId: occTeacher.id, source: "conflict-fix", updatedAt: new Date().toISOString() },
                  [occupiedKey]: { subjectId: targetSubject.id, teacherId: targetTeacher.id, source: "conflict-fix", updatedAt: new Date().toISOString() },
                };
                const nextDrafts = {
                  ...currentDrafts,
                  [emptyCellKey]: { subjectId: occSubject.id, teacherId: occTeacher.id },
                  [occupiedKey]: { subjectId: targetSubject.id, teacherId: targetTeacher.id },
                };
                return { nextAssignments, nextDrafts };
              },
            });
            break;
          }
          if (options.length > 0) break;
        }
      }

      // Check if another subject has excess periods that can be replaced
      const subjectUsage = new Map();
      sectionCellKeys.forEach((ck) => {
        const a = currentAssignments[ck];
        if (a?.subjectId) subjectUsage.set(a.subjectId, (subjectUsage.get(a.subjectId) || 0) + 1);
      });

      for (const [sId, count] of subjectUsage.entries()) {
        const otherSubj = subjectsById.get(sId);
        const req = parseBoundedNumber(otherSubj?.classesPerWeek, 1, 12, 4);
        if (count > req) {
          const repKey = sectionCellKeys.find((ck) => currentAssignments[ck]?.subjectId === sId);
          if (repKey) {
            const [, rSlotId] = splitCellKey(repKey);
            const rSlot = slotsById.get(rSlotId);
            let teacher = assignedTeacher && isTeacherEligible({ teacher: assignedTeacher, subject: targetSubject, section: targetSection, slot: rSlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: targetSection.id }) ? assignedTeacher : null;
            if (!teacher) {
              teacher = activeTeachers.find((t) => isTeacherEligible({ teacher: t, subject: targetSubject, section: targetSection, slot: rSlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: targetSection.id }));
            }
            if (teacher && rSlot) {
              options.push({
                label: `Replace excess ${formatSubjectDisplayName(otherSubj)} at ${formatDayPeriodOrdinalLabel(rSlot)}`,
                description: `Replace surplus session of ${formatSubjectDisplayName(otherSubj)} with missing ${formatSubjectDisplayName(targetSubject)} (assigned to ${teacher.name}).`,
                apply: () => {
                  const nextAssignments = { ...currentAssignments, [repKey]: { subjectId: targetSubject.id, teacherId: teacher.id, source: "conflict-fix", updatedAt: new Date().toISOString() } };
                  const nextDrafts = { ...currentDrafts, [repKey]: { subjectId: targetSubject.id, teacherId: teacher.id } };
                  return { nextAssignments, nextDrafts };
                },
              });
              break;
            }
          }
        }
      }
    }
  }

  // 3. WEEKLY QUOTA EXCEEDED (Over-scheduled subject)
  else if (message.includes("exceeding required") || message.includes("classes per week")) {
    category = "Subject Over-Scheduled";
    severity = "warning";

    if (cellKeys.length > 0) {
      const lastKey = cellKeys[cellKeys.length - 1];
      const [secId, slotId] = splitCellKey(lastKey);
      const section = sectionsById.get(secId);
      const slot = slotsById.get(slotId);
      const asgn = currentAssignments[lastKey];
      const subject = asgn?.subjectId ? subjectsById.get(asgn.subjectId) : null;

      if (section && slot && subject) {
        const sectionCells = Object.keys(currentAssignments).filter((ck) => splitCellKey(ck)[0] === section.id);
        const offered = getSubjectsForSection(section, subjects, scheduleType);
        const subCounts = new Map();
        sectionCells.forEach((ck) => {
          const a = currentAssignments[ck];
          if (a?.subjectId) subCounts.set(a.subjectId, (subCounts.get(a.subjectId) || 0) + 1);
        });
        const allPlacementRules3 = getAllPlacementRules(config, scheduleType);
        const slotLastInfo3 = getDynamicLastPeriodInfo({
          sectionId: section.id,
          day: slot.day,
          assignments: currentAssignments,
          slotsById,
          subjectsById,
          placementRules: allPlacementRules3,
          excludeCellKey: lastKey,
          dayMaxPeriod: getSectionDayMaxPeriod(section, slot.day, scheduleType, config, slot),
        });
        const missingSubjects = offered.filter((s) => (subCounts.get(s.id) || 0) < parseBoundedNumber(s.classesPerWeek, 1, 12, 4));

        for (const missingSubj of missingSubjects) {
          if (isSubjectRestrictedForSlot(missingSubj, slot, config?.constraints, config, scheduleType, {
            section,
            assignments: currentAssignments,
            slotsById,
            subjectsById,
            excludeCellKey: lastKey,
          })) continue;
          if (
            !isDynamicLastPeriodSubject(missingSubj, allPlacementRules3) &&
            slotLastInfo3.otherLastPeriods.length > 0 &&
            Number(slot.period || 0) >= Math.min(...slotLastInfo3.otherLastPeriods)
          ) {
            continue;
          }
          const teacher = activeTeachers.find((t) => isTeacherEligible({ teacher: t, subject: missingSubj, section, slot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: section.id }));
          if (teacher) {
            options.push({
              label: `Replace with missing ${formatSubjectDisplayName(missingSubj)}`,
              description: `Change ${formatDayPeriodOrdinalLabel(slot)} from surplus ${formatSubjectDisplayName(subject)} to required ${formatSubjectDisplayName(missingSubj)} with ${teacher.name}.`,
              apply: () => {
                const nextAssignments = { ...currentAssignments, [lastKey]: { subjectId: missingSubj.id, teacherId: teacher.id, source: "conflict-fix", updatedAt: new Date().toISOString() } };
                const nextDrafts = { ...currentDrafts, [lastKey]: { subjectId: missingSubj.id, teacherId: teacher.id } };
                return { nextAssignments, nextDrafts };
              },
            });
            break;
          }
        }

        options.push({
          label: `Unassign excess period at ${formatDayPeriodOrdinalLabel(slot)}`,
          description: `Remove this surplus assignment to adhere strictly to the subject's weekly period quota.`,
          apply: () => {
            const nextAssignments = { ...currentAssignments };
            delete nextAssignments[lastKey];
            const nextDrafts = { ...currentDrafts };
            delete nextDrafts[lastKey];
            return { nextAssignments, nextDrafts };
          },
        });
      }
    }
  }

  // 4. SAME-DAY DUPLICATE SUBJECT
  else if (message.includes("times on") && message.includes("scheduled")) {
    category = "Daily Duplicate Session";
    severity = "warning";

    if (cellKeys.length > 0) {
      const duplicateKey = cellKeys[cellKeys.length - 1];
      const [secId, slotId] = splitCellKey(duplicateKey);
      const section = sectionsById.get(secId);
      const currentSlot = slotsById.get(slotId);
      const asgn = currentAssignments[duplicateKey];
      const subject = asgn?.subjectId ? subjectsById.get(asgn.subjectId) : null;
      const teacher = asgn?.teacherId ? facultyById.get(asgn.teacherId) : null;

      if (section && currentSlot && subject) {
        const placementRules4 = getAllPlacementRules(config, scheduleType);
        const isSubjDynLast4 = isDynamicLastPeriodSubject(subject, placementRules4);
        const validSlots = slots.filter((s) => isSlotValidForSection(section, s, scheduleType, config));
        const otherDayEmptySlots = validSlots.filter((s) => {
          if (s.day === currentSlot.day) return false;
          const ck = createCellKey(section.id, s.id);
          if (currentAssignments[ck]) return false;
          const sectionCells = Object.keys(currentAssignments).filter((k) => splitCellKey(k)[0] === section.id);
          const hasSubOnDay = sectionCells.some((k) => {
            const [, sId] = splitCellKey(k);
            return slotsById.get(sId)?.day === s.day && currentAssignments[k]?.subjectId === subject.id;
          });
          if (hasSubOnDay) return false;
          if (isSubjectRestrictedForSlot(subject, s, config?.constraints, config, scheduleType, {
            section,
            assignments: currentAssignments,
            slotsById,
            subjectsById,
            excludeCellKey: duplicateKey,
          })) return false;
          if (!isSubjDynLast4) {
            const targetLastInfo = getDynamicLastPeriodInfo({
              sectionId: section.id,
              day: s.day,
              assignments: currentAssignments,
              slotsById,
              subjectsById,
              placementRules: placementRules4,
              excludeCellKey: duplicateKey,
              dayMaxPeriod: getSectionDayMaxPeriod(section, s.day, scheduleType, config, s),
            });
            if (targetLastInfo.otherLastPeriods.length > 0 && Number(s.period || 0) >= Math.min(...targetLastInfo.otherLastPeriods)) {
              return false;
            }
          }
          return true;
        });

        for (const targetSlot of otherDayEmptySlots) {
          let t = teacher && isTeacherEligible({ teacher, subject, section, slot: targetSlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: section.id }) ? teacher : null;
          if (!t) {
            t = activeTeachers.find((tch) => isTeacherEligible({ teacher: tch, subject, section, slot: targetSlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: section.id }));
          }
          if (t) {
            options.push({
              label: `Move to ${formatDayPeriodOrdinalLabel(targetSlot)}`,
              description: `Move the duplicate session to ${formatDayPeriodOrdinalLabel(targetSlot)} where the section has no session of this subject yet.`,
              apply: () => {
                const targetKey = createCellKey(section.id, targetSlot.id);
                const nextAssignments = { ...currentAssignments };
                delete nextAssignments[duplicateKey];
                nextAssignments[targetKey] = { subjectId: subject.id, teacherId: t.id, source: "conflict-fix", updatedAt: new Date().toISOString() };
                const nextDrafts = { ...currentDrafts };
                delete nextDrafts[duplicateKey];
                nextDrafts[targetKey] = { subjectId: subject.id, teacherId: t.id };
                return { nextAssignments, nextDrafts };
              },
            });
            if (options.length >= 2) break;
          }
        }

        options.push({
          label: `Clear duplicate session at ${formatDayPeriodOrdinalLabel(currentSlot)}`,
          description: `Unassign this duplicate session to prevent exceeding max daily sessions.`,
          apply: () => {
            const nextAssignments = { ...currentAssignments };
            delete nextAssignments[duplicateKey];
            const nextDrafts = { ...currentDrafts };
            delete nextDrafts[duplicateKey];
            return { nextAssignments, nextDrafts };
          },
        });
      }
    }
  }

  // 5. PERIOD NOT VALID FOR SECTION SETTINGS
  else if (message.includes("period not valid for section settings")) {
    category = "Invalid Section Slot";
    severity = "critical";

    if (cellKeys.length > 0) {
      const cellKey = cellKeys[0];
      const [secId, slotId] = splitCellKey(cellKey);
      const section = sectionsById.get(secId);
      const slot = slotsById.get(slotId);
      const asgn = currentDrafts[cellKey] || currentAssignments[cellKey];
      const subject = asgn?.subjectId ? subjectsById.get(asgn.subjectId) : null;
      const teacher = asgn?.teacherId ? facultyById.get(asgn.teacherId) : null;

      if (section && subject) {
        const placementRules5 = getAllPlacementRules(config, scheduleType);
        const isSubjDynLast5 = isDynamicLastPeriodSubject(subject, placementRules5);
        const validSlots = slots.filter((s) => isSlotValidForSection(section, s, scheduleType, config));
        const openValidSlots = validSlots.filter((s) => !currentAssignments[createCellKey(section.id, s.id)]);

        for (const openSlot of openValidSlots) {
          if (isSubjectRestrictedForSlot(subject, openSlot, config?.constraints, config, scheduleType, {
            section,
            assignments: currentAssignments,
            slotsById,
            subjectsById,
            excludeCellKey: cellKey,
          })) continue;
          if (!isSubjDynLast5) {
            const targetLastInfo = getDynamicLastPeriodInfo({
              sectionId: section.id,
              day: openSlot.day,
              assignments: currentAssignments,
              slotsById,
              subjectsById,
              placementRules: placementRules5,
              excludeCellKey: cellKey,
              dayMaxPeriod: getSectionDayMaxPeriod(section, openSlot.day, scheduleType, config, openSlot),
            });
            if (targetLastInfo.otherLastPeriods.length > 0 && Number(openSlot.period || 0) >= Math.min(...targetLastInfo.otherLastPeriods)) {
              continue;
            }
          }
          let t = teacher && isTeacherEligible({ teacher, subject, section, slot: openSlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: section.id }) ? teacher : null;
          if (!t) {
            t = activeTeachers.find((tch) => isTeacherEligible({ teacher: tch, subject, section, slot: openSlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: section.id }));
          }
          if (t) {
            options.push({
              label: `Move to open valid slot (${formatDayPeriodOrdinalLabel(openSlot)})`,
              description: `Shift ${formatSubjectDisplayName(subject)} to a valid active timetable slot for ${section.name}.`,
              apply: () => {
                const targetKey = createCellKey(section.id, openSlot.id);
                const nextAssignments = { ...currentAssignments };
                delete nextAssignments[cellKey];
                nextAssignments[targetKey] = { subjectId: subject.id, teacherId: t.id, source: "conflict-fix", updatedAt: new Date().toISOString() };
                const nextDrafts = { ...currentDrafts };
                delete nextDrafts[cellKey];
                nextDrafts[targetKey] = { subjectId: subject.id, teacherId: t.id };
                return { nextAssignments, nextDrafts };
              },
            });
            break;
          }
        }
      }

      options.push({
        label: `Clear invalid cell assignment`,
        description: `Unassign this slot since it lies outside the section's active periods or configuration.`,
        apply: () => {
          const nextAssignments = { ...currentAssignments };
          delete nextAssignments[cellKey];
          const nextDrafts = { ...currentDrafts };
          delete nextDrafts[cellKey];
          return { nextAssignments, nextDrafts };
        },
      });
    }
  }

  // 6. SUBJECT PERIOD RESTRICTION (Subject restricted for this period)
  else if (
    message.includes("is restricted for this period") &&
    subjects.some((s) => (s.subjectName && message.includes(s.subjectName)) || (s.subjectCode && message.includes(s.subjectCode)) || (s.name && message.includes(s.name)) || (s.code && message.includes(s.code))) &&
    !activeTeachers.some((t) => message.includes(t.name))
  ) {
    category = "Subject Period Restriction";
    severity = "critical";

    if (cellKeys.length > 0) {
      const cellKey = cellKeys[0];
      const [secId, slotId] = splitCellKey(cellKey);
      const section = sectionsById.get(secId);
      const slot = slotsById.get(slotId);
      const asgn = currentDrafts[cellKey] || currentAssignments[cellKey];
      const subject = asgn?.subjectId ? subjectsById.get(asgn.subjectId) : null;
      const teacher = asgn?.teacherId ? facultyById.get(asgn.teacherId) : null;

      if (section && slot && subject) {
        const placementRules6 = getAllPlacementRules(config, scheduleType);
        const isSubjDynLast6 = isDynamicLastPeriodSubject(subject, placementRules6);
        const validSlots = slots.filter((s) => isSlotValidForSection(section, s, scheduleType, config));
        const openSlots = validSlots.filter((s) => {
          const ck = createCellKey(section.id, s.id);
          if (currentAssignments[ck]) return false;
          if (isSubjectRestrictedForSlot(subject, s, config?.constraints, config, scheduleType, {
            section,
            assignments: currentAssignments,
            slotsById,
            subjectsById,
            excludeCellKey: cellKey,
          })) return false;
          if (!isSubjDynLast6) {
            const targetLastInfo = getDynamicLastPeriodInfo({
              sectionId: section.id,
              day: s.day,
              assignments: currentAssignments,
              slotsById,
              subjectsById,
              placementRules: placementRules6,
              excludeCellKey: cellKey,
              dayMaxPeriod: getSectionDayMaxPeriod(section, s.day, scheduleType, config, s),
            });
            if (targetLastInfo.otherLastPeriods.length > 0 && Number(s.period || 0) >= Math.min(...targetLastInfo.otherLastPeriods)) {
              return false;
            }
          }
          return teacher ? !busyMap.get(teacher.id)?.has(s.id) : true;
        });

        if (openSlots.length > 0) {
          const openSlot = openSlots[0];
          let t = teacher && isTeacherEligible({ teacher, subject, section, slot: openSlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: section.id }) ? teacher : null;
          if (!t) {
            t = activeTeachers.find((tch) => isTeacherEligible({ teacher: tch, subject, section, slot: openSlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: section.id }));
          }
          if (t) {
            options.push({
              label: `Move subject to unrestricted slot (${formatDayPeriodOrdinalLabel(openSlot)})`,
              description: `Shift ${formatSubjectDisplayName(subject)} to ${formatDayPeriodOrdinalLabel(openSlot)} where the subject has no restriction.`,
              apply: () => {
                const newKey = createCellKey(section.id, openSlot.id);
                const nextAssignments = { ...currentAssignments };
                delete nextAssignments[cellKey];
                nextAssignments[newKey] = { subjectId: subject.id, teacherId: t.id, source: "conflict-fix", updatedAt: new Date().toISOString() };
                const nextDrafts = { ...currentDrafts };
                delete nextDrafts[cellKey];
                nextDrafts[newKey] = { subjectId: subject.id, teacherId: t.id };
                return { nextAssignments, nextDrafts };
              },
            });
          }
        }

        if (options.length === 0 && isSubjDynLast6) {
          const pRule6 = findPlacementRuleForSubject(subject, placementRules6);
          const effectiveSubj6 = pRule6 ? { ...subject, ...pRule6 } : subject;
          const levelConfig6 = scheduleType === "jhs" ? config?.jhs : config?.shs;
          const activeDays6 = extractDaysFromLevelConfig(levelConfig6)?.daySequence || [];
          const baseDays6 = activeDays6.length > 0 ? activeDays6 : Array.from(new Set(validSlots.map((s) => s.day).filter(Boolean)));
          const candidateDays =
            effectiveSubj6.preferredDay && effectiveSubj6.preferredDay !== "any"
              ? baseDays6.filter((d) => d === effectiveSubj6.preferredDay)
              : baseDays6;
          const dynamicPlan = computeDynamicLastPlacementPlan({
            section,
            targetSubject: subject,
            candidateDays,
            assignments: currentAssignments,
            drafts: currentDrafts,
            validSectionSlots: validSlots,
            slotsById,
            subjectsById,
            sectionsById,
            facultyById,
            activeTeachers,
            config,
            scheduleType,
            preferTeacherId: teacher?.id || null,
            excludeCellKey: cellKey,
          });
          if (dynamicPlan) {
            options.push({
              label: dynamicPlan.label,
              description: dynamicPlan.description,
              apply: () => ({
                nextAssignments: dynamicPlan.nextAssignments,
                nextDrafts: dynamicPlan.nextDrafts,
              }),
            });
          }
        }

        // Intra-section swap with another unrestricted subject
        if (!isSubjDynLast6) {
          const sectionCells = Object.keys(currentAssignments).filter(
            (ck) => splitCellKey(ck)[0] === section.id && ck !== cellKey
          );
          for (const otherCk of sectionCells) {
            const [, otherSlotId] = splitCellKey(otherCk);
            const otherSlot = slotsById.get(otherSlotId);
            const otherAsgn = currentDrafts[otherCk] || currentAssignments[otherCk];
            const otherSubj = otherAsgn?.subjectId ? subjectsById.get(otherAsgn.subjectId) : null;
            const otherTeacher = otherAsgn?.teacherId ? facultyById.get(otherAsgn.teacherId) : null;

            if (!otherSlot || !otherSubj || !otherTeacher) continue;
            if (otherSubj.id === subject.id) continue;
            if (isPlacementLockedSubject(otherSubj, placementRules6)) continue;
            if (isSubjectRestrictedForSlot(subject, otherSlot, config?.constraints, config, scheduleType, {
              section,
              assignments: currentAssignments,
              slotsById,
              subjectsById,
              excludeCellKey: otherCk,
            })) continue;
            if (isSubjectRestrictedForSlot(otherSubj, slot, config?.constraints, config, scheduleType, {
              section,
              assignments: currentAssignments,
              slotsById,
              subjectsById,
              excludeCellKey: cellKey,
            })) continue;
            if (otherSlot.day !== slot.day) {
              const slotLastInfo = getDynamicLastPeriodInfo({
                sectionId: section.id,
                day: slot.day,
                assignments: currentAssignments,
                slotsById,
                subjectsById,
                placementRules: placementRules6,
                excludeCellKey: cellKey,
                dayMaxPeriod: getSectionDayMaxPeriod(section, slot.day, scheduleType, config, slot),
              });
              const otherLastInfo = getDynamicLastPeriodInfo({
                sectionId: section.id,
                day: otherSlot.day,
                assignments: currentAssignments,
                slotsById,
                subjectsById,
                placementRules: placementRules6,
                excludeCellKey: otherCk,
                dayMaxPeriod: getSectionDayMaxPeriod(section, otherSlot.day, scheduleType, config, otherSlot),
              });
              if (slotLastInfo.otherLastPeriods.length > 0 && Number(slot.period || 0) >= Math.min(...slotLastInfo.otherLastPeriods)) continue;
              if (otherLastInfo.otherLastPeriods.length > 0 && Number(otherSlot.period || 0) >= Math.min(...otherLastInfo.otherLastPeriods)) continue;
            }

            let curTeacherEligible = teacher && isTeacherEligible({ teacher, subject, section, slot: otherSlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: section.id });
            let othTeacherEligible = isTeacherEligible({ teacher: otherTeacher, subject: otherSubj, section, slot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: section.id });

            if (curTeacherEligible && othTeacherEligible) {
              options.push({
                label: `Swap with ${formatSubjectDisplayName(otherSubj)} (${formatDayPeriodOrdinalLabel(otherSlot)})`,
                description: `Swap periods in ${section.name}: move ${formatSubjectDisplayName(subject)} to ${formatDayPeriodOrdinalLabel(otherSlot)} and ${formatSubjectDisplayName(otherSubj)} to ${formatDayPeriodOrdinalLabel(slot)}.`,
                apply: () => {
                  const nextAssignments = {
                    ...currentAssignments,
                    [cellKey]: { subjectId: otherSubj.id, teacherId: otherTeacher.id, source: "conflict-fix", updatedAt: new Date().toISOString() },
                    [otherCk]: { subjectId: subject.id, teacherId: teacher.id, source: "conflict-fix", updatedAt: new Date().toISOString() },
                  };
                  const nextDrafts = {
                    ...currentDrafts,
                    [cellKey]: { subjectId: otherSubj.id, teacherId: otherTeacher.id },
                    [otherCk]: { subjectId: subject.id, teacherId: teacher.id },
                  };
                  return { nextAssignments, nextDrafts };
                },
              });
              break;
            }
          }
        }

        options.push({
          label: `Clear restricted cell assignment`,
          description: `Unassign this slot so it can be scheduled in an allowed period.`,
          apply: () => {
            const nextAssignments = { ...currentAssignments };
            delete nextAssignments[cellKey];
            const nextDrafts = { ...currentDrafts };
            delete nextDrafts[cellKey];
            return { nextAssignments, nextDrafts };
          },
        });
      }
    }
  }

  // 7. TEACHER RESTRICTION / UNAVAILABLE PERIOD / EXPERTISE / GRADE MISMATCH
  else if (
    message.includes("restricted for this period") ||
    message.includes("is unavailable") ||
    message.includes("lacks subject expertise") ||
    message.includes("does not match Grade")
  ) {
    category = message.includes("restricted")
      ? "Teacher Restricted Period"
      : message.includes("unavailable")
      ? "Teacher Unavailable"
      : message.includes("expertise")
      ? "Teacher Expertise Mismatch"
      : "Teacher Grade Mismatch";
    severity = "critical";

    if (cellKeys.length > 0) {
      const cellKey = cellKeys[0];
      const [secId, slotId] = splitCellKey(cellKey);
      const section = sectionsById.get(secId);
      const slot = slotsById.get(slotId);
      const asgn = currentDrafts[cellKey] || currentAssignments[cellKey];
      const subject = asgn?.subjectId ? subjectsById.get(asgn.subjectId) : null;
      const currentTeacher = asgn?.teacherId ? facultyById.get(asgn.teacherId) : null;

      if (section && slot && subject) {
        const rawCandidates = activeTeachers.filter(
          (t) =>
            (!currentTeacher || t.id !== currentTeacher.id) &&
            isTeacherEligible({
              teacher: t,
              subject,
              section,
              slot,
              constraints: config?.constraints,
              teacherBusyBySlot: busyMap,
              excludedSectionId: section.id,
            })
        );
        const candidates = rankSubstituteCandidates(rawCandidates);

        candidates.slice(0, 2).forEach((cand) => {
          const loadRow = liveTeacherLoadMap.get(String(cand.id));
          const loadSuffix = loadRow ? ` (${loadRow.totalHours}/${loadRow.maxTeachingContactHours}h)` : "";
          options.push({
            label: `Assign qualified teacher (${cand.name}${loadSuffix})`,
            description: `Replace teacher with ${cand.name} who is certified and available at ${formatDayPeriodOrdinalLabel(slot)}.`,
            apply: () => {
              const nextAssignments = { ...currentAssignments, [cellKey]: { subjectId: subject.id, teacherId: cand.id, source: "conflict-fix", updatedAt: new Date().toISOString() } };
              const nextDrafts = { ...currentDrafts, [cellKey]: { subjectId: subject.id, teacherId: cand.id } };
              return { nextAssignments, nextDrafts };
            },
          });
        });

        if (currentTeacher) {
          const placementRules7 = getAllPlacementRules(config, scheduleType);
          const isSubjDynLast7 = isDynamicLastPeriodSubject(subject, placementRules7);
          const validSlots = slots.filter((s) => isSlotValidForSection(section, s, scheduleType, config));
          const openSlots = validSlots.filter((s) => {
            const ck = createCellKey(section.id, s.id);
            if (currentAssignments[ck]) return false;
            if (isSubjectRestrictedForSlot(subject, s, config?.constraints, config, scheduleType, {
              section,
              assignments: currentAssignments,
              slotsById,
              subjectsById,
              excludeCellKey: cellKey,
            })) return false;
            if (!isSubjDynLast7) {
              const targetLastInfo = getDynamicLastPeriodInfo({
                sectionId: section.id,
                day: s.day,
                assignments: currentAssignments,
                slotsById,
                subjectsById,
                placementRules: placementRules7,
                excludeCellKey: cellKey,
                dayMaxPeriod: getSectionDayMaxPeriod(section, s.day, scheduleType, config, s),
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
            options.push({
              label: `Move class to ${formatDayPeriodOrdinalLabel(openSlot)}`,
              description: `Shift ${formatSubjectDisplayName(subject)} to ${formatDayPeriodOrdinalLabel(openSlot)} where ${currentTeacher.name} has no restriction and is available.`,
              apply: () => {
                const newKey = createCellKey(section.id, openSlot.id);
                const nextAssignments = { ...currentAssignments };
                delete nextAssignments[cellKey];
                nextAssignments[newKey] = { subjectId: subject.id, teacherId: currentTeacher.id, source: "conflict-fix", updatedAt: new Date().toISOString() };
                const nextDrafts = { ...currentDrafts };
                delete nextDrafts[cellKey];
                nextDrafts[newKey] = { subjectId: subject.id, teacherId: currentTeacher.id };
                return { nextAssignments, nextDrafts };
              },
            });
          }
        }

        options.push({
          label: `Clear conflicting teacher assignment`,
          description: `Unassign this period to eliminate the constraint violation and re-assign cleanly.`,
          apply: () => {
            const nextAssignments = { ...currentAssignments };
            delete nextAssignments[cellKey];
            const nextDrafts = { ...currentDrafts };
            delete nextDrafts[cellKey];
            return { nextAssignments, nextDrafts };
          },
        });
      }
    }
  }

  // 8A. RESERVED LOCKED-SLOT OWNERSHIP CONFLICT (Subject B occupying slot locked to Subject A)
  else if (message.includes("which is reserved for")) {
    category = "Reserved Slot Conflict";
    severity = "critical";

    if (cellKeys.length > 0) {
      const cellKey = cellKeys[0];
      const [secId, slotId] = splitCellKey(cellKey);
      const section = sectionsById.get(secId);
      const slot = slotsById.get(slotId);
      const asgn = currentDrafts[cellKey] || currentAssignments[cellKey];
      const subject = asgn?.subjectId ? subjectsById.get(asgn.subjectId) : null;
      const teacher = asgn?.teacherId ? facultyById.get(asgn.teacherId) : null;

      if (section && slot && subject) {
        const allPlacementRules = getAllPlacementRules(config, scheduleType);
        const validSlots = slots.filter((s) => isSlotValidForSection(section, s, scheduleType, config));
        const secEligible = getSubjectsForSection(section, subjects, scheduleType);
        const lockedSubj =
          secEligible.find((es) =>
            getExactLockedSlotsForSubject(es, validSlots, allPlacementRules).some((ls) => ls.id === slot.id)
          ) || null;
        const reservedSlotIds = new Set();
        secEligible.forEach((es) => {
          getExactLockedSlotsForSubject(es, validSlots, allPlacementRules).forEach((ls) => {
            if (ls?.id) reservedSlotIds.add(ls.id);
          });
        });

        const occLabel = formatSubjectDisplayName(subject, "Current Subject");
        const lockedLabel = formatSubjectDisplayName(lockedSubj, "locked subject");
        const curSlotText = `${slot.day} ${formatPeriodOrdinalLabel(slot)}`;
        const levelCfg8 = scheduleType === "jhs" ? config?.jhs : config?.shs;
        const totalDays8 = (extractDaysFromLevelConfig(levelCfg8)?.daySequence || []).length || 5;
        const occClassesPerWeek = parseBoundedNumber(subject?.classesPerWeek, 1, 12, 4);
        const occMaxPerDay = subject?.isDoublePeriod
          ? 2
          : (occClassesPerWeek > totalDays8 ? Math.ceil(occClassesPerWeek / totalDays8) : 1);

        const cloneBusyWithout = (releasedTeacherIds, releasedSlotId) => {
          const nextMap = new Map();
          busyMap.forEach((tMap, tId) => {
            const copy = new Map(tMap);
            if (releasedTeacherIds.includes(tId)) copy.delete(releasedSlotId);
            nextMap.set(tId, copy);
          });
          return nextMap;
        };

        // Option 1: If the locked subject is misplaced in another slot, offer a 1-click swap
        if (lockedSubj) {
          const otherEntry = Object.entries(currentAssignments).find(([ck, a]) => {
            if (!ck.startsWith(`${section.id}|`) || ck === cellKey) return false;
            return a?.subjectId === lockedSubj.id;
          });
          if (otherEntry) {
            const [otherKey, otherAsgn] = otherEntry;
            const [, otherSlotId] = splitCellKey(otherKey);
            const otherSlot = slotsById.get(otherSlotId);
            const otherTeacher = otherAsgn?.teacherId ? facultyById.get(otherAsgn.teacherId) : null;
            if (otherSlot) {
              const occTeacherIds = collectAssignmentTeacherIds(asgn);
              const lockTeacherIds = collectAssignmentTeacherIds(otherAsgn);
              const simBusyForOcc = cloneBusyWithout(occTeacherIds, slot.id);
              const simBusyForLock = cloneBusyWithout(lockTeacherIds, otherSlot.id);
              const occAllowedAtOther =
                !isSubjectRestrictedForSlot(subject, otherSlot, config?.constraints, config, scheduleType, {
                  section,
                  assignments: currentAssignments,
                  slotsById,
                  subjectsById,
                  excludeCellKey: cellKey,
                }) &&
                (!teacher ||
                  isTeacherEligible({
                    teacher,
                    subject,
                    section,
                    slot: otherSlot,
                    constraints: config?.constraints,
                    teacherBusyBySlot: simBusyForOcc,
                    excludedSectionId: section.id,
                  }));
              const lockAllowedAtCur =
                !otherTeacher ||
                isTeacherEligible({
                  teacher: otherTeacher,
                  subject: lockedSubj,
                  section,
                  slot,
                  constraints: config?.constraints,
                  teacherBusyBySlot: simBusyForLock,
                  excludedSectionId: section.id,
                });

              if (occAllowedAtOther && lockAllowedAtCur) {
                const otherSlotText = `${otherSlot.day} ${formatPeriodOrdinalLabel(otherSlot)}`;
                options.push({
                  label: `Swap ${occLabel} and ${lockedLabel} (${curSlotText} <-> ${otherSlotText})`,
                  description: `Return ${lockedLabel} to its reserved slot at ${curSlotText} and move ${occLabel} to ${otherSlotText}.`,
                  apply: () => {
                    const nextAssignments = {
                      ...currentAssignments,
                      [cellKey]: { ...otherAsgn, source: "conflict-fix", updatedAt: new Date().toISOString() },
                      [otherKey]: { ...asgn, source: "conflict-fix", updatedAt: new Date().toISOString() },
                    };
                    const nextDrafts = {
                      ...currentDrafts,
                      [cellKey]: { subjectId: otherAsgn.subjectId, teacherId: otherAsgn.teacherId, coTeacherIds: otherAsgn.coTeacherIds, breakoutAssignments: otherAsgn.breakoutAssignments, breakoutNote: otherAsgn.breakoutNote },
                      [otherKey]: { subjectId: asgn.subjectId, teacherId: asgn.teacherId, coTeacherIds: asgn.coTeacherIds, breakoutAssignments: asgn.breakoutAssignments, breakoutNote: asgn.breakoutNote },
                    };
                    return { nextAssignments, nextDrafts };
                  },
                });
              }
            }
          }
        }

        // Option 2: Relocate Subject B to a valid open non-reserved slot
        for (const openSlot of validSlots) {
          const openKey = createCellKey(section.id, openSlot.id);
          if (currentAssignments[openKey] || reservedSlotIds.has(openSlot.id)) continue;
          if (isSubjectRestrictedForSlot(subject, openSlot, config?.constraints, config, scheduleType, {
            section,
            assignments: currentAssignments,
            slotsById,
            subjectsById,
            excludeCellKey: cellKey,
          })) continue;

          const dayCount = Object.entries(currentAssignments).reduce((acc, [ck, a]) => {
            if (!ck.startsWith(`${section.id}|`) || ck === cellKey || a?.subjectId !== subject.id) return acc;
            const sObj = slotsById.get(splitCellKey(ck)[1]);
            return sObj?.day === openSlot.day ? acc + 1 : acc;
          }, 0);
          if (dayCount >= occMaxPerDay) continue;

          const occTeacherIds = collectAssignmentTeacherIds(asgn);
          const simBusy = cloneBusyWithout(occTeacherIds, slot.id);
          const teacherOk = !teacher || isTeacherEligible({
            teacher,
            subject,
            section,
            slot: openSlot,
            constraints: config?.constraints,
            teacherBusyBySlot: simBusy,
            excludedSectionId: section.id,
          });
          if (!teacherOk) continue;

          const openSlotText = `${openSlot.day} ${formatPeriodOrdinalLabel(openSlot)}`;
          options.push({
            label: `Move ${occLabel} to ${openSlotText}`,
            description: `Relocate ${occLabel} out of ${curSlotText} so ${lockedLabel} can occupy its locked slot.`,
            apply: () => {
              const nextAssignments = { ...currentAssignments };
              delete nextAssignments[cellKey];
              nextAssignments[openKey] = { ...asgn, source: "conflict-fix", updatedAt: new Date().toISOString() };
              const nextDrafts = { ...currentDrafts };
              delete nextDrafts[cellKey];
              nextDrafts[openKey] = {
                subjectId: asgn.subjectId,
                teacherId: asgn.teacherId,
                coTeacherIds: asgn.coTeacherIds,
                breakoutAssignments: asgn.breakoutAssignments,
                breakoutNote: asgn.breakoutNote,
              };
              return { nextAssignments, nextDrafts };
            },
          });
          break;
        }

        // Option 3: Fallback only if no swap/relocate fits
        options.push({
          label: `Clear ${occLabel} from ${curSlotText}`,
          description: `Unassign ${occLabel} from ${curSlotText} to free the reserved slot for ${lockedLabel}.`,
          apply: () => {
            const nextAssignments = { ...currentAssignments };
            delete nextAssignments[cellKey];
            const nextDrafts = { ...currentDrafts };
            delete nextDrafts[cellKey];
            return { nextAssignments, nextDrafts };
          },
        });
      }
    }
  }

  // 8. PREFERRED PLACEMENT LOCK (Locked to day or period slot)
  else if (message.includes("locked to")) {
    category = "Preferred Placement Lock";
    severity = "warning";

    if (cellKeys.length > 0) {
      const cellKey = cellKeys[0];
      const [secId, slotId] = splitCellKey(cellKey);
      const section = sectionsById.get(secId);
      const slot = slotsById.get(slotId);
      const asgn = currentDrafts[cellKey] || currentAssignments[cellKey];
      const subject = asgn?.subjectId ? subjectsById.get(asgn.subjectId) : null;
      const teacher = asgn?.teacherId ? facultyById.get(asgn.teacherId) : null;

      if (section && slot && subject) {
        const allPlacementRules = getAllPlacementRules(config, scheduleType);
        const pRule = findPlacementRuleForSubject(subject, allPlacementRules);
        const effectiveSubj = pRule ? { ...subject, ...pRule } : (subject || {});
        const isSubjDynLast8 = isDynamicLastPeriodSubject(subject, allPlacementRules);

        const validSlots = slots.filter((s) => isSlotValidForSection(section, s, scheduleType, config));
        const candidateSlots = validSlots.filter((s) => {
          if (effectiveSubj.preferredDay && effectiveSubj.preferredDay !== "any" && s.day !== effectiveSubj.preferredDay) return false;
          if (isSubjectRestrictedForSlot(subject, s, config?.constraints, config, scheduleType, {
            section,
            assignments: currentAssignments,
            slotsById,
            subjectsById,
            excludeCellKey: cellKey,
          })) return false;
          if (!isSubjDynLast8) {
            const targetLastInfo = getDynamicLastPeriodInfo({
              sectionId: section.id,
              day: s.day,
              assignments: currentAssignments,
              slotsById,
              subjectsById,
              placementRules: allPlacementRules,
              excludeCellKey: cellKey,
              dayMaxPeriod: getSectionDayMaxPeriod(section, s.day, scheduleType, config, s),
            });
            if (targetLastInfo.otherLastPeriods.length > 0 && Number(s.period || 0) >= Math.min(...targetLastInfo.otherLastPeriods)) {
              return false;
            }
          }
          return true;
        });

        const openMatchingSlots = candidateSlots.filter((s) => !currentAssignments[createCellKey(section.id, s.id)]);
        for (const openSlot of openMatchingSlots) {
          let t = teacher && isTeacherEligible({ teacher, subject, section, slot: openSlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: section.id }) ? teacher : null;
          if (!t) {
            t = activeTeachers.find((tch) => isTeacherEligible({ teacher: tch, subject, section, slot: openSlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: section.id }));
          }
          if (t) {
            options.push({
              label: `Move to preferred slot (${formatDayPeriodOrdinalLabel(openSlot)})`,
              description: `Shift ${formatSubjectDisplayName(subject)} to its designated preferred time at ${formatDayPeriodOrdinalLabel(openSlot)}.`,
              apply: () => {
                const newKey = createCellKey(section.id, openSlot.id);
                const nextAssignments = { ...currentAssignments };
                delete nextAssignments[cellKey];
                nextAssignments[newKey] = { subjectId: subject.id, teacherId: t.id, source: "conflict-fix", updatedAt: new Date().toISOString() };
                const nextDrafts = { ...currentDrafts };
                delete nextDrafts[cellKey];
                nextDrafts[newKey] = { subjectId: subject.id, teacherId: t.id };
                return { nextAssignments, nextDrafts };
              },
            });
            break;
          }
        }

        if (options.length === 0) {
          const secEligible = getSubjectsForSection(section, subjects, scheduleType);
          const reservedSlotIds = new Set();
          secEligible.forEach((es) => {
            getExactLockedSlotsForSubject(es, validSlots, allPlacementRules).forEach((ls) => {
              if (ls?.id) reservedSlotIds.add(ls.id);
            });
          });
          const cloneBusyWithout = (releasedTeacherIds, releasedSlotId) => {
            const nextMap = new Map();
            busyMap.forEach((tMap, tId) => {
              const copy = new Map(tMap);
              if (releasedTeacherIds.includes(tId)) copy.delete(releasedSlotId);
              nextMap.set(tId, copy);
            });
            return nextMap;
          };

          const subjLabel = formatSubjectDisplayName(subject, "Subject");
          const curSlotText = `${slot.day} ${formatPeriodOrdinalLabel(slot)}`;
          const occupiedMatchingSlots = candidateSlots.filter((s) => Boolean(currentAssignments[createCellKey(section.id, s.id)]));

          // 1. Try swapping Subject A into its locked slot occupied by Subject B
          for (const occSlot of occupiedMatchingSlots) {
            const occKey = createCellKey(section.id, occSlot.id);
            const occAsgn = currentAssignments[occKey];
            const occSubj = occAsgn?.subjectId ? subjectsById.get(occAsgn.subjectId) : null;
            if (!occAsgn || !occSubj || occSubj.id === subject.id) continue;
            if (isPlacementLockedSubject(occSubj, allPlacementRules)) continue;

            const occTeacher = occAsgn.teacherId ? facultyById.get(occAsgn.teacherId) : null;
            const simBusyOcc = cloneBusyWithout(collectAssignmentTeacherIds(occAsgn), occSlot.id);
            const simBusySubj = cloneBusyWithout(collectAssignmentTeacherIds(asgn), slot.id);

            const occFitsCurrentSlot =
              !isSubjectRestrictedForSlot(occSubj, slot, config?.constraints, config, scheduleType, {
                section,
                assignments: currentAssignments,
                slotsById,
                subjectsById,
                excludeCellKey: occKey,
              }) &&
              (!occTeacher ||
                isTeacherEligible({
                  teacher: occTeacher,
                  subject: occSubj,
                  section,
                  slot,
                  constraints: config?.constraints,
                  teacherBusyBySlot: simBusyOcc,
                  excludedSectionId: section.id,
                }));

            let swapTeacher =
              teacher &&
              isTeacherEligible({
                teacher,
                subject,
                section,
                slot: occSlot,
                constraints: config?.constraints,
                teacherBusyBySlot: simBusySubj,
                excludedSectionId: section.id,
              })
                ? teacher
                : activeTeachers.find((tch) =>
                    isTeacherEligible({
                      teacher: tch,
                      subject,
                      section,
                      slot: occSlot,
                      constraints: config?.constraints,
                      teacherBusyBySlot: simBusySubj,
                      excludedSectionId: section.id,
                    })
                  );

            if (occFitsCurrentSlot && swapTeacher) {
              const occLabel = formatSubjectDisplayName(occSubj, "Occupying Subject");
              const occSlotText = `${occSlot.day} ${formatPeriodOrdinalLabel(occSlot)}`;
              options.push({
                label: `Swap ${subjLabel} with ${occLabel} (${occSlotText} <-> ${curSlotText})`,
                description: `Place ${subjLabel} in its locked slot at ${occSlotText} and move ${occLabel} to ${curSlotText}.`,
                apply: () => {
                  const nextAssignments = {
                    ...currentAssignments,
                    [occKey]: { ...asgn, subjectId: subject.id, teacherId: swapTeacher.id, source: "conflict-fix", updatedAt: new Date().toISOString() },
                    [cellKey]: { ...occAsgn, source: "conflict-fix", updatedAt: new Date().toISOString() },
                  };
                  const nextDrafts = {
                    ...currentDrafts,
                    [occKey]: { subjectId: subject.id, teacherId: swapTeacher.id },
                    [cellKey]: {
                      subjectId: occAsgn.subjectId,
                      teacherId: occAsgn.teacherId,
                      coTeacherIds: occAsgn.coTeacherIds,
                      breakoutAssignments: occAsgn.breakoutAssignments,
                      breakoutNote: occAsgn.breakoutNote,
                    },
                  };
                  return { nextAssignments, nextDrafts };
                },
              });
              break;
            }
          }

          // 2. Try relocating Subject B to a free non-reserved slot and moving Subject A into occSlot
          if (options.length === 0) {
            const levelCfgReloc = scheduleType === "jhs" ? config?.jhs : config?.shs;
            const totalDaysReloc = (extractDaysFromLevelConfig(levelCfgReloc)?.daySequence || []).length || 5;
            for (const occSlot of occupiedMatchingSlots) {
              const occKey = createCellKey(section.id, occSlot.id);
              const occAsgn = currentAssignments[occKey];
              const occSubj = occAsgn?.subjectId ? subjectsById.get(occAsgn.subjectId) : null;
              if (!occAsgn || !occSubj || occSubj.id === subject.id) continue;
              if (isPlacementLockedSubject(occSubj, allPlacementRules)) continue;

              const occTeacher = occAsgn.teacherId ? facultyById.get(occAsgn.teacherId) : null;
              const simBusySubj = cloneBusyWithout(collectAssignmentTeacherIds(asgn), slot.id);
              const targetTeacher =
                teacher &&
                isTeacherEligible({
                  teacher,
                  subject,
                  section,
                  slot: occSlot,
                  constraints: config?.constraints,
                  teacherBusyBySlot: simBusySubj,
                  excludedSectionId: section.id,
                })
                  ? teacher
                  : activeTeachers.find((tch) =>
                      isTeacherEligible({
                        teacher: tch,
                        subject,
                        section,
                        slot: occSlot,
                        constraints: config?.constraints,
                        teacherBusyBySlot: simBusySubj,
                        excludedSectionId: section.id,
                      })
                    );
              if (!targetTeacher) continue;

              const occMaxDay = occSubj.isDoublePeriod
                ? 2
                : (parseBoundedNumber(occSubj.classesPerWeek, 1, 12, 4) > totalDaysReloc ? Math.ceil(parseBoundedNumber(occSubj.classesPerWeek, 1, 12, 4) / totalDaysReloc) : 1);
              const simBusyOcc = cloneBusyWithout(collectAssignmentTeacherIds(occAsgn), occSlot.id);
              const relocSlot = validSlots.find((rs) => {
                const rKey = createCellKey(section.id, rs.id);
                if (currentAssignments[rKey] || reservedSlotIds.has(rs.id)) return false;
                if (isSubjectRestrictedForSlot(occSubj, rs, config?.constraints, config, scheduleType, {
                  section,
                  assignments: currentAssignments,
                  slotsById,
                  subjectsById,
                  excludeCellKey: occKey,
                })) return false;
                const dCount = Object.entries(currentAssignments).reduce((acc, [ck, a]) => {
                  if (!ck.startsWith(`${section.id}|`) || ck === occKey || a?.subjectId !== occSubj.id) return acc;
                  return slotsById.get(splitCellKey(ck)[1])?.day === rs.day ? acc + 1 : acc;
                }, 0);
                if (dCount >= occMaxDay) return false;
                return (
                  !occTeacher ||
                  isTeacherEligible({
                    teacher: occTeacher,
                    subject: occSubj,
                    section,
                    slot: rs,
                    constraints: config?.constraints,
                    teacherBusyBySlot: simBusyOcc,
                    excludedSectionId: section.id,
                  })
                );
              });

              if (relocSlot) {
                const relocKey = createCellKey(section.id, relocSlot.id);
                const occLabel = formatSubjectDisplayName(occSubj, "Occupying Subject");
                const occSlotText = `${occSlot.day} ${formatPeriodOrdinalLabel(occSlot)}`;
                const relocSlotText = `${relocSlot.day} ${formatPeriodOrdinalLabel(relocSlot)}`;
                options.push({
                  label: `Move ${occLabel} to ${relocSlotText} and place ${subjLabel} in ${occSlotText}`,
                  description: `Relocate ${occLabel} to open slot ${relocSlotText} and place ${subjLabel} in its locked slot.`,
                  apply: () => {
                    const nextAssignments = { ...currentAssignments };
                    delete nextAssignments[cellKey];
                    nextAssignments[relocKey] = { ...occAsgn, source: "conflict-fix", updatedAt: new Date().toISOString() };
                    nextAssignments[occKey] = { ...asgn, subjectId: subject.id, teacherId: targetTeacher.id, source: "conflict-fix", updatedAt: new Date().toISOString() };
                    const nextDrafts = { ...currentDrafts };
                    delete nextDrafts[cellKey];
                    nextDrafts[relocKey] = {
                      subjectId: occAsgn.subjectId,
                      teacherId: occAsgn.teacherId,
                      coTeacherIds: occAsgn.coTeacherIds,
                      breakoutAssignments: occAsgn.breakoutAssignments,
                      breakoutNote: occAsgn.breakoutNote,
                    };
                    nextDrafts[occKey] = { subjectId: subject.id, teacherId: targetTeacher.id };
                    return { nextAssignments, nextDrafts };
                  },
                });
                break;
              }
            }
          }
        }

        if (options.length === 0 && isSubjDynLast8) {
          const levelConfig8 = scheduleType === "jhs" ? config?.jhs : config?.shs;
          const activeDays8 = extractDaysFromLevelConfig(levelConfig8)?.daySequence || [];
          const baseDays8 = activeDays8.length > 0 ? activeDays8 : Array.from(new Set(validSlots.map((s) => s.day).filter(Boolean)));
          const candidateDays =
            effectiveSubj.preferredDay && effectiveSubj.preferredDay !== "any"
              ? baseDays8.filter((d) => d === effectiveSubj.preferredDay)
              : baseDays8;
          const dynamicPlan = computeDynamicLastPlacementPlan({
            section,
            targetSubject: subject,
            candidateDays,
            assignments: currentAssignments,
            drafts: currentDrafts,
            validSectionSlots: validSlots,
            slotsById,
            subjectsById,
            sectionsById,
            facultyById,
            activeTeachers,
            config,
            scheduleType,
            preferTeacherId: teacher?.id || null,
            excludeCellKey: cellKey,
          });
          if (dynamicPlan) {
            options.push({
              label: dynamicPlan.label,
              description: dynamicPlan.description,
              apply: () => ({
                nextAssignments: dynamicPlan.nextAssignments,
                nextDrafts: dynamicPlan.nextDrafts,
              }),
            });
          }
        }

        options.push({
          label: `Clear out-of-preference assignment`,
          description: `Unassign this period so it can be re-assigned into the designated slot.`,
          apply: () => {
            const nextAssignments = { ...currentAssignments };
            delete nextAssignments[cellKey];
            const nextDrafts = { ...currentDrafts };
            delete nextDrafts[cellKey];
            return { nextAssignments, nextDrafts };
          },
        });
      }
    }
  }

  // 9. DOUBLE PERIOD BLOCK (Consecutive periods required)
  else if (message.includes("requires a Double Period block")) {
    category = "Double Period Block";
    severity = "warning";

    if (cellKeys.length > 0) {
      options.push({
        label: `Clear non-consecutive block`,
        description: `Unassign one of the non-adjacent periods so it can be placed in a consecutive slot.`,
        apply: () => {
          const targetKey = cellKeys[cellKeys.length - 1];
          const nextAssignments = { ...currentAssignments };
          delete nextAssignments[targetKey];
          const nextDrafts = { ...currentDrafts };
          delete nextDrafts[targetKey];
          return { nextAssignments, nextDrafts };
        },
      });
    }
  }

  // 10. SUBJECT NOT ELIGIBLE FOR SECTION
  else if (message.includes("is not eligible for this section")) {
    category = "Section Eligibility Mismatch";
    severity = "critical";

    if (cellKeys.length > 0) {
      const cellKey = cellKeys[0];
      const [secId, slotId] = splitCellKey(cellKey);
      const section = sectionsById.get(secId);
      const slot = slotsById.get(slotId);

      if (section && slot) {
        const sectionCellKeys = Object.keys(currentAssignments).filter(
          (ck) => splitCellKey(ck)[0] === section.id && ck !== cellKey
        );
        const eligibleSubjs = getSubjectsForSection(section, subjects, scheduleType);
        const subjectCounts = new Map();
        sectionCellKeys.forEach((ck) => {
          const a = currentDrafts[ck] || currentAssignments[ck];
          if (a?.subjectId) {
            subjectCounts.set(a.subjectId, (subjectCounts.get(a.subjectId) || 0) + 1);
          }
        });

        // Find eligible subjects that are actually under-scheduled for this section
        const underScheduledEligible = eligibleSubjs.filter((s) => {
          const count = subjectCounts.get(s.id) || 0;
          const req = parseBoundedNumber(s.classesPerWeek, 1, 12, 4);
          return count < req;
        });

        const placementRules10 = getAllPlacementRules(config, scheduleType);
        const slotLastInfo10 = getDynamicLastPeriodInfo({
          sectionId: section.id,
          day: slot.day,
          assignments: currentAssignments,
          slotsById,
          subjectsById,
          placementRules: placementRules10,
          excludeCellKey: cellKey,
          dayMaxPeriod: getSectionDayMaxPeriod(section, slot.day, scheduleType, config, slot),
        });

        for (const repSubj of underScheduledEligible) {
          if (isSubjectRestrictedForSlot(repSubj, slot, config?.constraints, config, scheduleType, {
            section,
            assignments: currentAssignments,
            slotsById,
            subjectsById,
            excludeCellKey: cellKey,
          })) continue;
          if (
            !isDynamicLastPeriodSubject(repSubj, placementRules10) &&
            slotLastInfo10.otherLastPeriods.length > 0 &&
            Number(slot.period || 0) >= Math.min(...slotLastInfo10.otherLastPeriods)
          ) {
            continue;
          }
          const repTeacher = activeTeachers.find((t) =>
            isTeacherEligible({
              teacher: t,
              subject: repSubj,
              section,
              slot,
              constraints: config?.constraints,
              teacherBusyBySlot: busyMap,
              excludedSectionId: section.id,
            })
          );
          if (repTeacher) {
            options.push({
              label: `Replace with missing ${formatSubjectDisplayName(repSubj)}`,
              description: `Assign required curriculum subject ${formatSubjectDisplayName(repSubj)} with ${repTeacher.name}.`,
              apply: () => {
                const nextAssignments = { ...currentAssignments, [cellKey]: { subjectId: repSubj.id, teacherId: repTeacher.id, source: "conflict-fix", updatedAt: new Date().toISOString() } };
                const nextDrafts = { ...currentDrafts, [cellKey]: { subjectId: repSubj.id, teacherId: repTeacher.id } };
                return { nextAssignments, nextDrafts };
              },
            });
            break;
          }
        }

        options.push({
          label: `Clear ineligible assignment at ${formatDayPeriodOrdinalLabel(slot)}`,
          description: `Unassign this slot to completely eliminate the curriculum violation.`,
          apply: () => {
            const nextAssignments = { ...currentAssignments };
            delete nextAssignments[cellKey];
            const nextDrafts = { ...currentDrafts };
            delete nextDrafts[cellKey];
            return { nextAssignments, nextDrafts };
          },
        });
      }
    }
  }

  // Fallback if no specific options were produced
  if (options.length === 0) {
    if (cellKeys.length > 0) {
      options.push({
        label: `Clear cell assignment`,
        description: `Unassign this conflicting period so it can be rescheduled without violations.`,
        apply: () => {
          const nextAssignments = { ...currentAssignments };
          cellKeys.forEach((ck) => delete nextAssignments[ck]);
          const nextDrafts = { ...currentDrafts };
          cellKeys.forEach((ck) => delete nextDrafts[ck]);
          return { nextAssignments, nextDrafts };
        },
      });
    } else {
      options.push({
        label: `Re-evaluate Schedule`,
        description: `Verify current constraint status.`,
        apply: () => ({ nextAssignments: currentAssignments, nextDrafts: currentDrafts }),
      });
    }
  }

  const safeOptionIndex = options.length > 0 ? ((optionIndex % options.length) + options.length) % options.length : 0;
  const activeOption = options[safeOptionIndex] || options[0];

  return {
    category,
    severity,
    options,
    optionCount: options.length,
    activeOptionIndex: safeOptionIndex,
    activeOption,
  };
}
