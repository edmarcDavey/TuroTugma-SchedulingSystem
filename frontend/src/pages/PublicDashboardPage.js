/**
 * @file pages/PublicDashboardPage.js
 * @module pages/PublicDashboardPage
 * @description Unauthenticated Public / Teacher Portal (/public-dashboard) with responsive sidebar.
 */

import React, { useEffect, useState } from 'react';
import { FaChalkboardTeacher, FaTable, FaBars, FaTimes } from "react-icons/fa";
import FinalTimeTables from "../features/homepage/FinalTimeTables";
import CurrentAssignmentView from "../features/homepage/CurrentAssignmentView";
import { isAdminAuthenticated, clearAdminSession } from "../services/auth";
import { subscribeXamppSyncStatus } from "../services/xamppSync";

function getFromStorage(key, fallback) {
  try {
    const val = window.localStorage.getItem(key);
    return val ? JSON.parse(val) : fallback;
  } catch {
    return fallback;
  }
}

function normalizeSections(sectionsRaw, scheduleType = "jhs") {
  if (!sectionsRaw || typeof sectionsRaw !== "object") {
    return [];
  }
  if (scheduleType === "jhs") {
    return [7, 8, 9, 10]
      .flatMap((grade) => {
        const gradeConfig = sectionsRaw?.jhs?.[grade];
        const entries = Array.isArray(gradeConfig?.sections) ? gradeConfig.sections : [];
        return entries.map((section, index) => ({
          id: `jhs-${grade}-${index}`,
          level: "jhs",
          grade,
          name: section?.name || `Grade ${grade} Section ${index + 1}`,
          classification: section?.classification || "Regular",
          track: section?.track || "",
        }));
      })
      .sort((left, right) => {
        if (left.grade !== right.grade) {
          return left.grade - right.grade;
        }
        return left.name.localeCompare(right.name);
      });
  }
  // Add SHS logic if needed
  return [];
}

function navLinkItemStyle(active) {
  return {
    textAlign: "left",
    background: active ? "rgba(255,255,255,0.2)" : "transparent",
    color: "#ffffff",
    border: active ? "1px solid rgba(255,255,255,0.25)" : "1px solid transparent",
    borderRadius: 10,
    padding: "10px 12px",
    fontSize: 13.5,
    fontWeight: active ? 700 : 500,
    textDecoration: "none",
    display: "flex",
    alignItems: "center",
    gap: 10,
    whiteSpace: "nowrap",
    cursor: "pointer",
  };
}

export default function PublicDashboard() {
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.innerWidth <= 860 || (window.innerHeight <= 500 && window.innerWidth <= 1024);
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [syncStatus, setSyncStatus] = useState({ connected: false, engine: "offline" });
  const [adminAuthed, setAdminAuthed] = useState(() => isAdminAuthenticated());

  useEffect(() => {
    if (!adminAuthed) return undefined;
    const verifyAuth = () => {
      if (!isAdminAuthenticated()) {
        setAdminAuthed(false);
      }
    };
    const handleVisibility = () => {
      if (!document.hidden) verifyAuth();
    };
    window.addEventListener("focus", verifyAuth);
    document.addEventListener("visibilitychange", handleVisibility);
    const intervalId = window.setInterval(verifyAuth, 30000);
    return () => {
      window.removeEventListener("focus", verifyAuth);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.clearInterval(intervalId);
    };
  }, [adminAuthed]);

  useEffect(() => {
    const unsub = subscribeXamppSyncStatus((st) => setSyncStatus({ ...st }));
    return () => unsub();
  }, []);

  useEffect(() => {
    const handleResize = () => {
      const mobile = window.innerWidth <= 860 || (window.innerHeight <= 500 && window.innerWidth <= 1024);
      setIsMobile(mobile);
      if (!mobile) {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const [activeTab, setActiveTab] = useState(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get("tab");
      if (tab === "final-timetables" || tab === "final-time-tables") {
        return "final-timetables";
      }
    }
    return "current-assignment";
  });

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
    if (typeof window !== "undefined") {
      const url = new URL(window.location);
      url.searchParams.set("tab", tab);
      window.history.replaceState({}, "", url);
    }
  };

  let content;
  if (activeTab === "current-assignment") {
    content = (
      <div>
        <CurrentAssignmentView />
      </div>
    );
  } else if (activeTab === "final-timetables") {
    content = (
      <div>
        <FinalTimeTables />
      </div>
    );
  }

  return (
    <main className={`turotugma-dashboard-main ${isMobile ? "turotugma-dashboard-main--mobile" : ""}`}>
      {isMobile && (
        <header className="turotugma-no-print tt-shell-mobile-bar">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Toggle Navigation Menu"
              className="tt-shell-mobile-btn"
            >
              {mobileMenuOpen ? <FaTimes size={16} /> : <FaBars size={16} />}
            </button>
            <img src="/turotugma-logo.png" alt="TuroTugma" className="tt-shell-mobile-logo" />
            <div>
              <div style={{ fontSize: 15, fontWeight: 800, lineHeight: 1.1 }}>TuroTugma</div>
              <div style={{ fontSize: 10.5, opacity: 0.85 }}>
                {activeTab === "final-timetables" ? "Final Time Tables" : "Current Assignment View"}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", gap: 6 }}>
            <button
              type="button"
              onClick={() => handleTabChange("current-assignment")}
              style={{
                border: "1px solid rgba(255,255,255,0.3)",
                background: activeTab === "current-assignment" ? "#ffffff" : "rgba(255,255,255,0.14)",
                color: activeTab === "current-assignment" ? "#3B4197" : "#ffffff",
                borderRadius: 7,
                padding: "5px 9px",
                fontSize: 11,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Live
            </button>
            <button
              type="button"
              onClick={() => handleTabChange("final-timetables")}
              style={{
                border: "1px solid rgba(255,255,255,0.3)",
                background: activeTab === "final-timetables" ? "#ffffff" : "rgba(255,255,255,0.14)",
                color: activeTab === "final-timetables" ? "#3B4197" : "#ffffff",
                borderRadius: 7,
                padding: "5px 9px",
                fontSize: 11,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Timetables
            </button>
          </div>
        </header>
      )}

      {isMobile && mobileMenuOpen && (
        <div className="turotugma-no-print tt-shell-backdrop" onClick={() => setMobileMenuOpen(false)} />
      )}

      <aside
        className="turotugma-no-print tt-shell-sidebar"
        style={{
          width: 272,
          minWidth: 272,
          transform: isMobile ? (mobileMenuOpen ? "translateX(0)" : "translateX(-105%)") : "none",
          padding: "24px 20px",
          zIndex: isMobile ? 100 : 50,
          overflowY: "auto",
          boxShadow: isMobile && mobileMenuOpen ? "10px 0 30px rgba(0,0,0,0.35)" : "none",
        }}
      >
        <div className="tt-shell-brand" style={{ gap: 10 }}>
          <img src="/turotugma-logo.png" alt="TuroTugma" className="tt-shell-brand-logo" />
          <div>
            <p style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>TuroTugma</p>
            <p style={{ margin: "2px 0 0", fontSize: 11, opacity: 0.8 }}>Public Dashboard</p>
          </div>
        </div>
        <div className="tt-shell-nav-label">Navigation</div>
        <nav className="tt-shell-nav" style={{ gap: 8 }}>
          <button
            type="button"
            id="public-nav-current-assignment"
            style={{
              ...navLinkItemStyle(activeTab === "current-assignment"),
              width: "100%",
              fontFamily: "inherit",
              outline: "none",
            }}
            onClick={() => handleTabChange("current-assignment")}
          >
            <FaChalkboardTeacher style={{ flexShrink: 0 }} />
            <span>Current Assignment View</span>
          </button>
          <button
            type="button"
            id="public-nav-final-timetables"
            style={{
              ...navLinkItemStyle(activeTab === "final-timetables"),
              width: "100%",
              fontFamily: "inherit",
              outline: "none",
            }}
            onClick={() => handleTabChange("final-timetables")}
          >
            <FaTable style={{ flexShrink: 0 }} />
            <span>Final Time Tables</span>
          </button>
        </nav>
        <div className="tt-shell-footer" style={{ paddingTop: 14 }}>
          {(() => {
            const isMysqlSync = syncStatus.connected && syncStatus.engine === "mysql";
            const isApacheSync = syncStatus.connected && syncStatus.engine !== "mysql";
            const syncTitle = isMysqlSync
              ? "Connected to XAMPP MySQL (turotugma_db). All browsers & devices on this LAN share live data."
              : isApacheSync
                ? "Connected to XAMPP Apache (File Sync). Start MySQL in XAMPP Control Panel for phpMyAdmin tables."
                : "XAMPP Apache is offline. Showing data stored locally in this browser.";
            return (
              <div
                title={syncTitle}
                className="tt-shell-sync-box"
                style={{
                  gap: 8,
                  padding: "7px 11px",
                  background: isMysqlSync
                    ? "rgba(15, 23, 42, 0.45)"
                    : isApacheSync
                      ? "rgba(30, 58, 138, 0.55)"
                      : "rgba(51, 65, 85, 0.5)",
                  border: isMysqlSync
                    ? "1px solid rgba(34, 197, 94, 0.45)"
                    : isApacheSync
                      ? "1px solid rgba(96, 165, 250, 0.45)"
                      : "1px solid rgba(255, 255, 255, 0.18)",
                }}
              >
                <span
                  className="tt-sync-dot"
                  style={{
                    background: isMysqlSync ? "#22c55e" : isApacheSync ? "#38bdf8" : "#f59e0b",
                    boxShadow: isMysqlSync
                      ? "0 0 8px #22c55e"
                      : isApacheSync
                        ? "0 0 8px #38bdf8"
                        : "none",
                  }}
                />
                <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                  {isMysqlSync
                    ? "MySQL Live LAN Sync"
                    : isApacheSync
                      ? "Apache File Sync"
                      : "Local Browser Only"}
                </span>
              </div>
            );
          })()}

          {adminAuthed ? (
            <div style={{ display: "grid", gap: 8 }}>
              <a
                href="/dashboard"
                style={{
                  display: "block",
                  textDecoration: "none",
                  color: "#3B4197",
                  background: "#ffffff",
                  border: "none",
                  borderRadius: 10,
                  padding: "10px 12px",
                  fontSize: 13,
                  fontWeight: 700,
                  textAlign: "center",
                  boxShadow: "0 2px 8px rgba(0,0,0,0.15)",
                }}
              >
                ← Return to Admin Panel
              </a>
              <button
                type="button"
                onClick={() => {
                  clearAdminSession();
                  setAdminAuthed(false);
                }}
                style={{
                  display: "block",
                  width: "100%",
                  color: "#fee2e2",
                  background: "rgba(220, 38, 38, 0.18)",
                  border: "1px solid rgba(254, 202, 202, 0.35)",
                  borderRadius: 10,
                  padding: "8px 12px",
                  fontSize: 12.5,
                  fontWeight: 700,
                  textAlign: "center",
                  cursor: "pointer",
                }}
              >
                Log Out (Admin)
              </button>
            </div>
          ) : null}
          <a href="/" className="tt-shell-portal-btn" style={{ display: "block", padding: "10px 12px", fontSize: 13, fontWeight: 600 }}>
            ← Back to Homepage
          </a>
        </div>
      </aside>
      <section
        className="turotugma-dashboard-section"
        style={{
          width: "100%",
          marginLeft: isMobile ? 0 : 272,
          padding: isMobile ? "16px 12px 72px" : 36,
        }}
      >
        {content}
      </section>
    </main>
  );
}
