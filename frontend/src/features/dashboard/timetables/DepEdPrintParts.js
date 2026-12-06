/**
 * @file features/dashboard/timetables/DepEdPrintParts.js
 * @module dashboard/timetables/DepEdPrintParts
 * @description Shared DepEd Top Header, JHS/SHS Signatory Block, and section normalizers.
 */

import React, { useEffect, useState, useRef, useMemo } from "react";
import html2pdf from "html2pdf.js";
import {
  DepEdOfficialSeal,
  SchoolOfficialSeal,
  BagongPilipinasLogo,
  DepEdWordmarkLogo,
} from "../../../components/common/DepEdSeals";
import { DEFAULT_SIGNATORIES_BY_LEVEL, getLevelBranding } from "../school-profile/defaults";
import "../../../styles/timetables.css";

export function getFromStorage(key, fallback) {
  try {
    const val = window.localStorage.getItem(key);
    return val ? JSON.parse(val) : fallback;
  } catch {
    return fallback;
  }
}

export const PUBLISHED_STORAGE_KEY = "turotugma_published_schedules";
export const DRAFTS_STORAGE_KEY = "turotugma_schedule_drafts";
export const SECTIONS_STORAGE_KEY = "turotugma_sections_created";
export const SUBJECTS_STORAGE_KEY = "turotugma_subjects";
export const FACULTY_STORAGE_KEY = "turotugma_faculty";

export function normalizeSections(sectionsRaw, scheduleType = "jhs") {
  let list = [];
  if (sectionsRaw && typeof sectionsRaw === "object") {
    if (scheduleType === "jhs") {
      list = [7, 8, 9, 10].flatMap((grade) => {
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
    } else {
      list = [11, 12].flatMap((grade) => {
        const gradeConfig = sectionsRaw?.shs?.[grade];
        const entries = Array.isArray(gradeConfig?.sections) ? gradeConfig.sections : [];
        return entries.map((section, index) => ({
          id: `shs-${grade}-${index}`,
          originalId: section?.id,
          level: "shs",
          grade: Number(grade),
          name: section?.name || `Grade ${grade} Section ${index + 1}`,
          classification: "",
          track: section?.track || "",
        }));
      });
    }
  }

  if (list.length === 0 && scheduleType === "jhs") {
    list = [7, 8, 9, 10].map((grade) => ({
      id: `jhs-${grade}-0`,
      level: "jhs",
      grade,
      name: `Grade ${grade} - Section 1`,
      classification: "Regular",
      track: "",
    }));
  }

  return list.sort((left, right) => {
    if (left.grade !== right.grade) {
      return left.grade - right.grade;
    }
    return String(left.name).localeCompare(String(right.name));
  });
}

export function buildSlotsForTimetable(config, scheduleType = "jhs") {
  const levelConfig = config?.[scheduleType] || config?.jhs || {};
  const regularDays = Array.isArray(levelConfig.regularDays) && levelConfig.regularDays.length > 0
    ? levelConfig.regularDays
    : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
  const shortenedDays = Array.isArray(levelConfig.shortenedDays) ? levelConfig.shortenedDays : [];
  const maxPeriods = levelConfig.periods?.regular || 8;

  const slots = [];
  const activeDays = Array.from(new Set([...regularDays, ...shortenedDays]));

  activeDays.forEach((day) => {
    const isShortened = shortenedDays.includes(day);
    for (let period = 1; period <= maxPeriods; period++) {
      const slotId = `${day}-P${period}`;
      slots.push({
        id: slotId,
        day,
        period,
        sessionType: isShortened ? "shortened" : "regular",
        label: `${period}${period === 1 ? "st" : period === 2 ? "nd" : period === 3 ? "rd" : "th"} Period`,
      });
    }
  });
  return slots;
}

export const DEFAULT_PROFILE_FALLBACK = {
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
      showSchoolSealInHeader: false,
      headerMastheadFormat: "fraktur_traditional",
      footerLogoFormat: "tri_logo",
      depedLogoUrl: "",
      depedSealUrl: "",
      depedWordmarkUrl: "",
      schoolLogoUrl: "/diadi-nhs-logo.png?v=1980",
      bagongPilipinasLogoUrl: "",
    },
    shs: {
      showDepEdSeal: true,
      showDepEdWordmark: true,
      showSchoolSealInHeader: false,
      headerMastheadFormat: "fraktur_clean",
      footerLogoFormat: "tri_logo",
      depedLogoUrl: "",
      depedSealUrl: "",
      depedWordmarkUrl: "",
      schoolLogoUrl: "/diadi-nhs-logo.png?v=1980",
      bagongPilipinasLogoUrl: "",
    },
  },
  signatoryMode: "level_specific",
  signatoriesByLevel: DEFAULT_SIGNATORIES_BY_LEVEL,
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

export function getEffectiveSchoolProfile() {
  const stored = getFromStorage("turotugma_school_profile", null);
  if (!stored || typeof stored !== "object") return DEFAULT_PROFILE_FALLBACK;

  const defaultJhs = DEFAULT_PROFILE_FALLBACK.signatoriesByLevel?.jhs || DEFAULT_SIGNATORIES_BY_LEVEL.jhs;
  const defaultShs = DEFAULT_PROFILE_FALLBACK.signatoriesByLevel?.shs || DEFAULT_SIGNATORIES_BY_LEVEL.shs;
  const storedJhs = stored.signatoriesByLevel?.jhs || {};
  const storedShs = stored.signatoriesByLevel?.shs || {};

  return {
    ...DEFAULT_PROFILE_FALLBACK,
    ...stored,
    address: stored.address || DEFAULT_PROFILE_FALLBACK.address,
    email: stored.email || DEFAULT_PROFILE_FALLBACK.email,
    website: stored.website || DEFAULT_PROFILE_FALLBACK.website,
    signatoriesByLevel: {
      jhs: {
        ...defaultJhs,
        ...storedJhs,
        preparedBy: (Array.isArray(storedJhs.preparedBy) && storedJhs.preparedBy.length > 0)
          ? storedJhs.preparedBy
          : (Array.isArray(stored.signatories?.preparedBy) && stored.signatories.preparedBy.length > 0)
            ? stored.signatories.preparedBy
            : defaultJhs.preparedBy,
        conformed: storedJhs.conformed?.name
          ? storedJhs.conformed
          : stored.signatories?.conformed?.name
            ? stored.signatories.conformed
            : defaultJhs.conformed,
        recommendingApproval: storedJhs.recommendingApproval?.name
          ? storedJhs.recommendingApproval
          : stored.signatories?.recommendingApproval?.name
            ? stored.signatories.recommendingApproval
            : defaultJhs.recommendingApproval,
        approved: storedJhs.approved?.name
          ? storedJhs.approved
          : stored.signatories?.approved?.name
            ? stored.signatories.approved
            : defaultJhs.approved,
      },
      shs: {
        ...defaultShs,
        ...storedShs,
        preparedBy: (Array.isArray(storedShs.preparedBy) && storedShs.preparedBy.length > 0)
          ? storedShs.preparedBy
          : defaultShs.preparedBy,
        conformed: storedShs.conformed?.name
          ? storedShs.conformed
          : defaultShs.conformed,
        recommendingApproval: storedShs.recommendingApproval?.name
          ? storedShs.recommendingApproval
          : defaultShs.recommendingApproval,
        approved: storedShs.approved?.name
          ? storedShs.approved
          : defaultShs.approved,
      },
    },
    signatories: {
      preparedBy: (Array.isArray(stored.signatories?.preparedBy) && stored.signatories.preparedBy.length > 0)
        ? stored.signatories.preparedBy
        : DEFAULT_PROFILE_FALLBACK.signatories.preparedBy,
      conformed: (stored.signatories?.conformed?.name)
        ? stored.signatories.conformed
        : DEFAULT_PROFILE_FALLBACK.signatories.conformed,
      recommendingApproval: (stored.signatories?.recommendingApproval?.name)
        ? stored.signatories.recommendingApproval
        : DEFAULT_PROFILE_FALLBACK.signatories.recommendingApproval,
      approved: (stored.signatories?.approved?.name)
        ? stored.signatories.approved
        : DEFAULT_PROFILE_FALLBACK.signatories.approved,
    },
  };
}

export function SignatoryBlock({ schoolProfile, sectionId, level }) {
  const profile = schoolProfile || DEFAULT_PROFILE_FALLBACK;

  let targetLevel = level;
  if (!targetLevel && sectionId) {
    const sId = String(sectionId).toLowerCase();
    if (sId.includes("shs") || sId.includes("11") || sId.includes("12") || sId.includes("senior")) {
      targetLevel = "shs";
    } else {
      targetLevel = "jhs";
    }
  }
  if (!targetLevel) {
    targetLevel = "jhs";
  }

  const isShs = targetLevel === "shs";
  const defaultLevelData = isShs
    ? (DEFAULT_PROFILE_FALLBACK.signatoriesByLevel?.shs || DEFAULT_SIGNATORIES_BY_LEVEL.shs)
    : (DEFAULT_PROFILE_FALLBACK.signatoriesByLevel?.jhs || DEFAULT_SIGNATORIES_BY_LEVEL.jhs);

  const levelData = (profile?.signatoriesByLevel && profile?.signatoriesByLevel[targetLevel])
    ? profile.signatoriesByLevel[targetLevel]
    : defaultLevelData;

  const preparedByList = (Array.isArray(levelData?.preparedBy) && levelData.preparedBy.length > 0)
    ? levelData.preparedBy
    : (Array.isArray(profile?.signatories?.preparedBy) && profile.signatories.preparedBy.length > 0 && !isShs)
      ? profile.signatories.preparedBy
      : defaultLevelData.preparedBy;

  const conformed = levelData?.conformed?.name
    ? levelData.conformed
    : (!isShs && profile?.signatories?.conformed?.name)
      ? profile.signatories.conformed
      : defaultLevelData.conformed;

  const recommending = levelData?.recommendingApproval?.name
    ? levelData.recommendingApproval
    : (!isShs && profile?.signatories?.recommendingApproval?.name)
      ? profile.signatories.recommendingApproval
      : defaultLevelData.recommendingApproval;

  const approved = levelData?.approved?.name
    ? levelData.approved
    : (!isShs && profile?.signatories?.approved?.name)
      ? profile.signatories.approved
      : defaultLevelData.approved;

  const preparedHeading = levelData?.preparedByHeading || (isShs ? "Prepared by:" : "Prepared by (Timetable Committee / Subject Coordinators):");
  const conformedHeading = levelData?.conformedHeading || (isShs ? "Reviewed:" : "Conformed:");
  const recommendingHeading = levelData?.recommendingApprovalHeading || "Recommending Approval:";
  const approvedHeading = levelData?.approvedHeading || "Approved:";

  const showConformed = levelData?.showConformed !== false && Boolean(conformed?.name?.trim());

  const address = profile.address || DEFAULT_PROFILE_FALLBACK.address;
  const email = profile.email || DEFAULT_PROFILE_FALLBACK.email;
  const website = profile.website || DEFAULT_PROFILE_FALLBACK.website;

  return (
    <div className="signatory-container" style={{ marginTop: 12, paddingTop: 4, fontFamily: "Arial, sans-serif", width: "100%", pageBreakInside: "avoid", breakInside: "avoid" }}>
      {isShs ? (
        /* Senior High School Official DO 017 SDO Approval Format (2x2 Balanced Grid or Streamlined) */
        <div className="signatory-shs-grid" style={{ marginBottom: 8 }}>
          {/* Row 1: Prepared by (Left) & Reviewed (Right if enabled) */}
          <div className="signatory-row" style={{ display: "flex", justifyContent: showConformed ? "space-between" : "center", alignItems: "flex-start", gap: 32, marginBottom: 12 }}>
            <div className="signatory-box" style={{ flex: showConformed ? 1 : undefined, maxWidth: showConformed ? 360 : 640, width: showConformed ? undefined : "100%", margin: showConformed ? 0 : "0 auto" }}>
              <div className="signatory-heading" style={{ fontSize: 10.5, fontWeight: 700, color: "#000", marginBottom: 6, textAlign: showConformed ? "left" : "center" }}>{preparedHeading}</div>
              <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.max(1, preparedByList.length)}, 1fr)`, gap: 12, textAlign: "center", marginTop: 4 }}>
                {preparedByList.map((sig, idx) => (
                  <div key={idx} style={{ padding: "0 4px" }}>
                    <div className="signatory-name" style={{ fontSize: 10, fontWeight: 800, color: "#000", textTransform: "uppercase", textDecoration: "underline", lineHeight: 1.15 }}>
                      {sig.name || "ROBERTO D. CUTILLON"}
                    </div>
                    <div className="signatory-title" style={{ fontSize: 9, fontWeight: 700, color: "#222", marginTop: 2, lineHeight: 1.1 }}>
                      {sig.title || "School Principal IV"}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {showConformed && (
              <div className="signatory-box" style={{ flex: 1, maxWidth: 360 }}>
                <div className="signatory-heading" style={{ fontSize: 10.5, fontWeight: 700, color: "#000", marginBottom: 6 }}>{conformedHeading}</div>
                <div style={{ textAlign: "center", marginTop: 4 }}>
                  <div className="signatory-name" style={{ fontSize: 10, fontWeight: 800, color: "#000", textTransform: "uppercase", textDecoration: "underline", lineHeight: 1.15 }}>
                    {conformed?.name || "MARICEL S. FRANCO PhD, CESE"}
                  </div>
                  <div className="signatory-title" style={{ fontSize: 9, fontWeight: 700, color: "#222", marginTop: 2, lineHeight: 1.1 }}>
                    {conformed?.title || "Chief Education Supervisor, CID"}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Row 2: Recommending Approval (Left) & Approved (Right) */}
          <div className="signatory-row" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 32, marginBottom: 8 }}>
            <div className="signatory-box" style={{ flex: 1, maxWidth: 360 }}>
              <div className="signatory-heading" style={{ fontSize: 10.5, fontWeight: 700, color: "#000", marginBottom: 6 }}>{recommendingHeading}</div>
              <div style={{ textAlign: "center", marginTop: 4 }}>
                <div className="signatory-name" style={{ fontSize: 10, fontWeight: 800, color: "#000", textTransform: "uppercase", textDecoration: "underline", lineHeight: 1.15 }}>
                  {recommending?.name || "ADONIS C. CEPEREZ EdD, CESE"}
                </div>
                <div className="signatory-title" style={{ fontSize: 9, fontWeight: 700, color: "#222", marginTop: 2, lineHeight: 1.1 }}>
                  {recommending?.title || "Assistant Schools Division Superintendent"}
                </div>
              </div>
            </div>

            <div className="signatory-box" style={{ flex: 1, maxWidth: 360 }}>
              <div className="signatory-heading" style={{ fontSize: 10.5, fontWeight: 700, color: "#000", marginBottom: 6 }}>{approvedHeading}</div>
              <div style={{ textAlign: "center", marginTop: 4 }}>
                <div className="signatory-name" style={{ fontSize: 10, fontWeight: 800, color: "#000", textTransform: "uppercase", textDecoration: "underline", lineHeight: 1.15 }}>
                  {approved?.name || "ORLANDO E. MANUEL PhD, CESO V"}
                </div>
                <div className="signatory-title" style={{ fontSize: 9, fontWeight: 700, color: "#222", marginTop: 2, lineHeight: 1.1 }}>
                  {approved?.title || "Schools Division Superintendent"}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Junior High School Official District Level Format */
        <>
          {/* Upper row: Prepared by (left or full-width) and Conformed (right if enabled) */}
          <div className="signatory-row" style={{ display: "flex", justifyContent: showConformed ? "space-between" : "center", alignItems: "flex-start", gap: 16, marginBottom: 8 }}>
            <div style={{ flex: 1, width: showConformed ? undefined : "100%" }}>
              <div className="signatory-heading" style={{ fontSize: 10.5, fontWeight: 700, color: "#000", marginBottom: 6, textAlign: showConformed ? "left" : "center" }}>{preparedHeading}</div>
              <div className="signatory-grid" style={{ display: "grid", gridTemplateColumns: `repeat(${Math.max(1, preparedByList.length)}, 1fr)`, gap: 8, textAlign: "center" }}>
                {preparedByList.map((sig, idx) => (
                  <div key={idx} style={{ padding: "0 2px" }}>
                    <div className="signatory-name" style={{ fontSize: 9.5, fontWeight: 800, color: "#000", textTransform: "uppercase", textDecoration: "underline", lineHeight: 1.15 }}>
                      {sig.name || "COORDINATOR NAME"}
                    </div>
                    <div className="signatory-title" style={{ fontSize: 8.5, fontWeight: 700, color: "#222", marginTop: 2, lineHeight: 1.1 }}>
                      {sig.title || "Subject Coordinator"}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {showConformed && (
              <div className="signatory-col-right" style={{ width: 220, textAlign: "center", flexShrink: 0 }}>
                <div className="signatory-heading" style={{ fontSize: 10.5, fontWeight: 700, color: "#000", textAlign: "left", marginBottom: 6 }}>{conformedHeading}</div>
                <div className="signatory-name" style={{ fontSize: 9.5, fontWeight: 800, color: "#000", textTransform: "uppercase", textDecoration: "underline", lineHeight: 1.15 }}>
                  {conformed?.name || "CONFORMED NAME"}
                </div>
                <div className="signatory-title" style={{ fontSize: 8.5, fontWeight: 700, color: "#222", marginTop: 2, lineHeight: 1.1 }}>
                  {conformed?.title || "Asst. Principal Designate"}
                </div>
              </div>
            )}
          </div>

          {/* Middle row: Recommending Approval (left) and Approved (right) */}
          <div className="signatory-row signatory-row-mid" style={{ display: "flex", justifyContent: "space-around", alignItems: "flex-start", gap: 24, marginTop: 6, marginBottom: 6 }}>
            <div className="signatory-box" style={{ textAlign: "center", minWidth: 200 }}>
              <div className="signatory-heading" style={{ fontSize: 10.5, fontWeight: 700, color: "#000", marginBottom: 6 }}>{recommendingHeading}</div>
              <div className="signatory-name" style={{ fontSize: 9.5, fontWeight: 800, color: "#000", textTransform: "uppercase", textDecoration: "underline", lineHeight: 1.15 }}>
                {recommending?.name || "PRINCIPAL NAME"}
              </div>
              <div className="signatory-title" style={{ fontSize: 8.5, fontWeight: 700, color: "#222", marginTop: 2, lineHeight: 1.1 }}>
                {recommending?.title || "Secondary School Principal II"}
              </div>
            </div>

            <div className="signatory-box" style={{ textAlign: "center", minWidth: 200 }}>
              <div className="signatory-heading" style={{ fontSize: 10.5, fontWeight: 700, color: "#000", marginBottom: 6 }}>{approvedHeading}</div>
              <div className="signatory-name" style={{ fontSize: 9.5, fontWeight: 800, color: "#000", textTransform: "uppercase", textDecoration: "underline", lineHeight: 1.15 }}>
                {approved?.name || "SUPERVISOR NAME"}
              </div>
              <div className="signatory-title" style={{ fontSize: 8.5, fontWeight: 700, color: "#222", marginTop: 2, lineHeight: 1.1 }}>
                {approved?.title || "District_In-Charge"}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Official DepEd Footer Contact Bar with Logos (Photos 2 & 3) */}
      <div
        className="signatory-contact-bar"
        style={{
          borderTop: "1.5px solid #000",
          marginTop: 8,
          paddingTop: 6,
          display: "flex",
          alignItems: "center",
          justifyContent: "flex-start",
          gap: 16,
          width: "100%",
        }}
      >
        {/* Footer Logos (Photo 2: Tri-Logo or Photo 3: School Logo Only - Level Specific) */}
        {(() => {
          const branding = typeof getLevelBranding === "function"
            ? getLevelBranding(profile, targetLevel)
            : (profile?.brandingByLevel?.[targetLevel] || profile);
          const footerMode = branding?.footerLogoFormat || profile?.footerLogoFormat || (isShs ? "tri_logo" : "school_only");
          if (footerMode === "text_only") return null;

          const showTriLogo = footerMode === "tri_logo" || (footerMode === "auto" && isShs);
          const showDepEdWordmark = branding?.showDepEdWordmark !== false && footerMode !== "school_only";
          const showBagongPilipinas = (Boolean(branding?.showBagongPilipinas) || isShs) && footerMode === "tri_logo";
          const showSchoolSeal = branding?.showSchoolSeal !== false;

          const schoolLogo = (branding?.schoolLogoUrl && branding.schoolLogoUrl.startsWith("data:"))
            ? branding.schoolLogoUrl
            : (profile?.schoolLogoUrl && profile.schoolLogoUrl.startsWith("data:"))
            ? profile.schoolLogoUrl
            : "/diadi-nhs-logo.png?v=1980";
          const bagongPilipinasLogo = branding?.bagongPilipinasLogoUrl || profile?.bagongPilipinasLogoUrl;
          const depedWordmark = branding?.depedWordmarkUrl;

          return (
            <div className="signatory-footer-logos" style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
              {showDepEdWordmark && (
                depedWordmark ? (
                  <img src={depedWordmark} alt="DepEd Wordmark" style={{ height: 36, width: "auto", objectFit: "contain" }} />
                ) : (
                  <DepEdWordmarkLogo size={36} />
                )
              )}
              {showBagongPilipinas && (
                bagongPilipinasLogo ? (
                  <img src={bagongPilipinasLogo} alt="Bagong Pilipinas" style={{ width: 36, height: 36, objectFit: "contain" }} />
                ) : (
                  <BagongPilipinasLogo size={36} />
                )
              )}
              {showSchoolSeal && (
                schoolLogo ? (
                  <img
                    src={schoolLogo}
                    alt={`${profile?.schoolName || "Diadi National High School"} Seal`}
                    style={{ width: 36, height: 36, objectFit: "contain", borderRadius: "50%" }}
                  />
                ) : (
                  <SchoolOfficialSeal size={36} schoolName={profile?.schoolName} />
                )
              )}
            </div>
          );
        })()}

        {/* School Coordinates (Photo 2 & 3) */}
        <div style={{ fontSize: 9.5, lineHeight: 1.35, color: "#000", fontFamily: "Arial, sans-serif" }}>
          <div><strong>Address:</strong> {address}</div>
          <div><strong>E-mail:</strong> <span style={{ color: "#002b7f", textDecoration: "underline" }}>{email}</span></div>
          {website && <div><strong>Website:</strong> {website}</div>}
        </div>
      </div>
    </div>
  );
}

export function DepEdTopHeader({ schoolProfile, title, subtitle, adviserName, isDraft, level }) {
  const profile = schoolProfile || DEFAULT_PROFILE_FALLBACK;
  const isShs = level === "shs" || (subtitle && /(?:Grade\s*1[12]|1[12]\s*[-–]|Senior\s*High)/i.test(subtitle));
  const targetLevel = isShs ? "shs" : "jhs";
  const branding = typeof getLevelBranding === "function"
    ? getLevelBranding(profile, targetLevel)
    : (profile?.brandingByLevel?.[targetLevel] || profile);

  const showDepEdSeal = branding?.showDepEdSeal !== false;
  const depedLogo = branding?.depedSealUrl || branding?.depedLogoUrl || profile?.depedSealUrl || profile?.depedLogoUrl;

  return (
    <div className="deped-top-header" style={{ position: "relative", marginBottom: 12, textAlign: "center" }}>
      {isDraft && (
        <div className="deped-draft-badge" style={{ position: "absolute", top: 0, right: 0, padding: "2px 8px", background: "#fef3c7", color: "#b45309", border: "1px solid #f59e0b", borderRadius: 4, fontWeight: 800, fontSize: 11, zIndex: 2 }}>
          DRAFT - FOR APPROVAL
        </div>
      )}

      {/* Official Centered Circular DepEd Seal (Photo 1) */}
      {showDepEdSeal && (
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 3 }}>
          {depedLogo ? (
            <img src={depedLogo} alt="DepEd Seal" style={{ width: 48, height: 48, objectFit: "contain", borderRadius: "50%" }} />
          ) : (
            <DepEdOfficialSeal size={48} />
          )}
        </div>
      )}

      {/* Official DepEd Blackletter / Fraktur Masthead Typography (Photo 1) */}
      <div style={{ textAlign: "center" }}>
        <div
          className="deped-header-republic"
          style={{
            fontSize: 12.5,
            fontFamily: "'Old English Text MT', 'UnifrakturMaguntia', 'Cloister Black', 'Times New Roman', serif",
            fontWeight: 700,
            color: "#000",
            lineHeight: 1.15,
          }}
        >
          Republic of the Philippines
        </div>
        <div
          className="deped-header-department"
          style={{
            fontSize: 16.5,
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
            className="deped-header-region"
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
          className="deped-header-division"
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
          className="deped-header-school"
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

        {/* Schedule Document Title & Metadata */}
        <div
          className="deped-header-title"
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
          {title || "CLASSROOM PROGRAM"}
        </div>
        <div
          className="deped-header-sy"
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
        {subtitle && (
          <div
            className="deped-header-subtitle"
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
            {subtitle}
          </div>
        )}
        {adviserName && adviserName !== "-" && (
          <div
            className="deped-header-adviser"
            style={{ fontSize: 11, fontWeight: 700, color: "#333", marginTop: 2, lineHeight: 1.15 }}
          >
            Adviser: <span style={{ textTransform: "uppercase" }}>{adviserName}</span>
          </div>
        )}
      </div>
    </div>
  );
}
