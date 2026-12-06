/**
 * @file pages/DashboardPage.js
 * @module pages/DashboardPage
 * @description Protected Administrator workspace router (/dashboard?tab=...) with auth guard.
 */

import { useState, useEffect, useCallback } from "react";
import DashboardOverview from "../features/dashboard/DashboardOverview";
import DashboardShell from "../features/dashboard/DashboardShell";
import SchoolProfileSettings from "../features/dashboard/school-profile/SchoolProfileSettings";
import SectionsManagement from "../features/dashboard/SectionsManagement";
import SubjectsManagement from "../features/dashboard/subjects/SubjectsManagement";
import FacultyManagement from "../features/dashboard/faculty/FacultyManagement";
import ScheduleGenerator from "../features/dashboard/schedule-generator/ScheduleGenerator";
import TimeTables from "../features/dashboard/timetables/TimeTables";
import { isAdminAuthenticated, touchAdminSession } from "../services/auth";

const VALID_TABS = new Set([
  "dashboard",
  "school-profile",
  "sections",
  "subjects",
  "faculty",
  "schedule-maker",
  "schedule-generator",
  "time-tables",
  "substitute-finder",
]);

function getTabFromUrl() {
  if (typeof window === "undefined") return "dashboard";
  const raw = new URLSearchParams(window.location.search).get("tab") || "dashboard";
  if (raw === "schedule-maker") return "schedule-generator";
  return VALID_TABS.has(raw) ? raw : "dashboard";
}

export default function DashboardPage() {
  const [activeTab, setActiveTab] = useState(getTabFromUrl);
  const [authorized, setAuthorized] = useState(() => isAdminAuthenticated());

  useEffect(() => {
    if (!isAdminAuthenticated()) {
      setAuthorized(false);
      window.location.replace("/login");
      return;
    }
    setAuthorized(true);
    touchAdminSession();

    let lastTouchAt = Date.now();
    const handleActivity = () => {
      const now = Date.now();
      if (now - lastTouchAt < 30000) return;
      lastTouchAt = now;
      touchAdminSession();
    };

    const checkSession = () => {
      if (!isAdminAuthenticated()) {
        setAuthorized(false);
        window.location.replace("/login");
      }
    };

    const syncTabFromUrl = () => {
      setActiveTab(getTabFromUrl());
    };

    const activityEvents = ["click", "keydown", "pointerdown"];
    activityEvents.forEach((ev) => window.addEventListener(ev, handleActivity, { passive: true }));
    window.addEventListener("popstate", syncTabFromUrl);
    const intervalId = window.setInterval(checkSession, 30000);

    return () => {
      activityEvents.forEach((ev) => window.removeEventListener(ev, handleActivity));
      window.removeEventListener("popstate", syncTabFromUrl);
      window.clearInterval(intervalId);
    };
  }, []);

  if (!authorized) {
    return null;
  }

  const handleTabChange = useCallback((nextTab, href) => {
    const normalized = nextTab === "schedule-maker" ? "schedule-generator" : nextTab;
    const validTab = VALID_TABS.has(normalized) ? normalized : "dashboard";
    const targetUrl =
      href || (validTab === "dashboard" ? "/dashboard" : `/dashboard?tab=${validTab}`);
    if (window.location.pathname + window.location.search !== targetUrl) {
      window.history.pushState({ tab: validTab }, "", targetUrl);
    }
    setActiveTab(validTab);
  }, []);

  const renderTabContent = () => {
    switch (activeTab) {
      case "school-profile":
        return <SchoolProfileSettings />;
      case "sections":
        return <SectionsManagement />;
      case "subjects":
        return <SubjectsManagement />;
      case "faculty":
        return <FacultyManagement />;
      case "schedule-maker":
      case "schedule-generator":
        return <ScheduleGenerator />;
      case "time-tables":
        return <TimeTables key="time-tables" initialViewMode="sections" />;
      case "substitute-finder":
        return <TimeTables key="substitute-finder" initialViewMode="substitute" />;
      case "dashboard":
      default:
        return <DashboardOverview />;
    }
  };

  return (
    <DashboardShell activeTab={activeTab} onSelectTab={handleTabChange}>
      {renderTabContent()}
    </DashboardShell>
  );
}
