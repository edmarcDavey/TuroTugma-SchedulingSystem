/**
 * @file features/dashboard/DashboardShell.js
 * @module features/dashboard/DashboardShell
 * @description Collapsible Admin sidebar navigation, mobile drawer, XAMPP sync indicator, and logout.
 */

import { useState, useEffect } from "react";
import { FaTachometerAlt, FaBuilding, FaUsers, FaBook, FaChalkboardTeacher, FaCalendarAlt, FaTable, FaChevronLeft, FaChevronRight, FaSignOutAlt, FaUserClock, FaExternalLinkAlt, FaBars, FaTimes } from "react-icons/fa";
import { clearAdminSession } from "../../services/auth";
import { subscribeXamppSyncStatus } from "../../services/xamppSync";

export default function DashboardShell({ activeTab, onSelectTab, children }) {
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.innerWidth <= 860 || (window.innerHeight <= 500 && window.innerWidth <= 1024);
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [syncStatus, setSyncStatus] = useState({ connected: false, engine: "offline" });

  useEffect(() => {
    const unsub = subscribeXamppSyncStatus((st) => setSyncStatus({ ...st }));
    return () => unsub();
  }, []);

  const [isCollapsed, setIsCollapsed] = useState(() => {
    try {
      const saved = localStorage.getItem("turotugma_sidebar_collapsed");
      return saved !== null ? JSON.parse(saved) : false;
    } catch {
      return false;
    }
  });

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

  const toggleSidebar = () => {
    if (isMobile) {
      setMobileMenuOpen((prev) => !prev);
      return;
    }
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("turotugma_sidebar_collapsed", JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const navItems = [
    { key: "dashboard", label: "Dashboard", href: "/dashboard", icon: FaTachometerAlt },
    { key: "school-profile", label: "School Profile & Settings", href: "/dashboard?tab=school-profile", icon: FaBuilding },
    { key: "sections", label: "Sections", href: "/dashboard?tab=sections", icon: FaTable },
    { key: "subjects", label: "Subjects", href: "/dashboard?tab=subjects", icon: FaBook },
    { key: "faculty", label: "Faculty", href: "/dashboard?tab=faculty", icon: FaUsers },
    { key: "schedule-generator", label: "Schedule Generator", href: "/dashboard?tab=schedule-generator", icon: FaCalendarAlt },
    { key: "time-tables", label: "Time Tables", href: "/dashboard?tab=time-tables", icon: FaChalkboardTeacher },
    { key: "substitute-finder", label: "Pinch-Hit Finder", href: "/dashboard?tab=substitute-finder", icon: FaUserClock },
  ];

  const handleNavClick = (e, item) => {
    if (
      onSelectTab &&
      e.button === 0 &&
      !e.metaKey &&
      !e.ctrlKey &&
      !e.shiftKey &&
      !e.altKey
    ) {
      e.preventDefault();
      onSelectTab(item.key, item.href);
      if (isMobile) {
        setMobileMenuOpen(false);
      }
    }
  };

  const showCollapsedDesktop = !isMobile && isCollapsed;
  const activeNavLabel = navItems.find((i) => i.key === activeTab)?.label || "Admin Panel";
  const isMysqlSync = syncStatus.connected && syncStatus.engine === "mysql";
  const isApacheSync = syncStatus.connected && syncStatus.engine !== "mysql";
  const syncTitle = isMysqlSync
    ? "Connected to XAMPP MySQL (turotugma_db). All browsers & devices on this Wi-Fi share live data."
    : isApacheSync
      ? "Connected to XAMPP Apache (File Sync). Start MySQL in XAMPP Control Panel for phpMyAdmin tables."
      : "XAMPP Apache is offline. Start Apache & MySQL in XAMPP Control Panel to sync across browsers and devices.";

  return (
    <main
      className={`turotugma-dashboard-main ${isMobile ? "turotugma-dashboard-main--mobile" : ""}`}
    >
      {/* Mobile Top Header Bar */}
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
              <div style={{ fontSize: 10.5, opacity: 0.85 }}>{activeNavLabel}</div>
            </div>
          </div>

          <a href="/public-dashboard" className="tt-shell-mobile-link">
            <span>Public View</span>
            <FaExternalLinkAlt size={10} />
          </a>
        </header>
      )}

      {/* Mobile Drawer Backdrop */}
      {isMobile && mobileMenuOpen && (
        <div className="turotugma-no-print tt-shell-backdrop" onClick={() => setMobileMenuOpen(false)} />
      )}

      <aside
        className="turotugma-no-print tt-shell-sidebar"
        style={{
          width: isMobile ? 270 : showCollapsedDesktop ? 72 : 280,
          minWidth: isMobile ? 270 : showCollapsedDesktop ? 72 : 280,
          transform: isMobile ? (mobileMenuOpen ? "translateX(0)" : "translateX(-105%)") : "none",
          padding: showCollapsedDesktop ? "20px 10px" : "24px 20px",
          zIndex: isMobile ? 100 : 50,
          boxShadow: isMobile && mobileMenuOpen ? "10px 0 30px rgba(0,0,0,0.35)" : "none",
        }}
      >
        {/* Toggle Button (Desktop collapse OR Mobile close) */}
        {!isMobile ? (
          <button
            type="button"
            onClick={toggleSidebar}
            title={showCollapsedDesktop ? "Expand sidebar" : "Collapse sidebar"}
            className="tt-shell-collapse-btn"
          >
            {showCollapsedDesktop ? <FaChevronRight size={11} /> : <FaChevronLeft size={11} />}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close sidebar"
            className="tt-shell-close-btn"
          >
            <FaTimes size={14} />
          </button>
        )}

        {/* Brand Header */}
        <div
          className="tt-shell-brand"
          style={{
            justifyContent: showCollapsedDesktop ? "center" : "flex-start",
            gap: showCollapsedDesktop ? 0 : 10,
          }}
        >
          <img src="/turotugma-logo.png" alt="TuroTugma" className="tt-shell-brand-logo" />
          {!showCollapsedDesktop ? (
            <div style={{ whiteSpace: "nowrap", overflow: "hidden" }}>
              <p style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>TuroTugma</p>
              <p style={{ margin: "2px 0 0", fontSize: 11, opacity: 0.8 }}>Admin Panel</p>
            </div>
          ) : null}
        </div>

        {!showCollapsedDesktop ? <div className="tt-shell-nav-label">Navigation</div> : null}

        {/* Navigation Links */}
        <nav className="tt-shell-nav">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key || (activeTab === "schedule-maker" && item.key === "schedule-generator");
            return (
              <a
                key={item.key}
                href={item.href}
                onClick={(e) => handleNavClick(e, item)}
                title={showCollapsedDesktop ? item.label : undefined}
                className={`tt-shell-nav-item ${active ? "tt-shell-nav-item--active" : "tt-shell-nav-item--idle"}`}
                style={{
                  padding: showCollapsedDesktop ? "10px 0" : "10px 14px",
                  justifyContent: showCollapsedDesktop ? "center" : "flex-start",
                }}
              >
                <Icon style={{ fontSize: 16, minWidth: 16, marginRight: showCollapsedDesktop ? 0 : 10, flexShrink: 0 }} />
                {!showCollapsedDesktop ? (
                  <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {item.label}
                  </span>
                ) : null}
              </a>
            );
          })}
        </nav>

        {/* Footer / Sync Status, Portal Switcher & Logout (Pinned at bottom of viewport) */}
        <div className="tt-shell-footer">
          <div
            title={syncTitle}
            className="tt-shell-sync-box"
            style={{
              justifyContent: showCollapsedDesktop ? "center" : "flex-start",
              gap: showCollapsedDesktop ? 0 : 8,
              padding: showCollapsedDesktop ? "7px 0" : "7px 11px",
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
            {!showCollapsedDesktop && (
              <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                {isMysqlSync
                  ? "MySQL Live LAN Sync"
                  : isApacheSync
                    ? "Apache File Sync"
                    : "Local Browser Only"}
              </span>
            )}
          </div>

          <a
            href="/public-dashboard"
            title="Preview Public / Teacher Timetable Portal"
            className="tt-shell-portal-btn"
            style={{
              gap: showCollapsedDesktop ? 0 : 8,
              padding: showCollapsedDesktop ? "9px 0" : "9px 12px",
            }}
          >
            <FaExternalLinkAlt style={{ fontSize: 13 }} />
            {!showCollapsedDesktop ? <span>Public / Teacher View</span> : null}
          </a>

          <a
            href="/login"
            title="Logout"
            onClick={() => {
              clearAdminSession();
            }}
            className="tt-shell-logout-btn"
            style={{
              gap: showCollapsedDesktop ? 0 : 8,
              padding: showCollapsedDesktop ? "10px 0" : "10px 12px",
            }}
          >
            <FaSignOutAlt style={{ fontSize: 15 }} />
            {!showCollapsedDesktop ? <span>Logout</span> : null}
          </a>
        </div>
      </aside>

      <section
        className="turotugma-dashboard-section"
        style={{
          marginLeft: isMobile ? 0 : showCollapsedDesktop ? 72 : 280,
          padding: isMobile ? "16px 12px 72px" : showCollapsedDesktop ? "24px 20px" : 36,
          width: isMobile ? "100%" : `calc(100% - ${showCollapsedDesktop ? 72 : 280}px)`,
        }}
      >
        {children}
      </section>
    </main>
  );
}
