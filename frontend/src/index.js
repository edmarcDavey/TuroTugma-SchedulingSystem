/**
 * @file index.js
 * @module app/entrypoint
 * @description Client-side path router, XAMPP LAN sync root wrapper, and React 18 bootstrap.
 */

import React, { useEffect, useState } from "react";
import "./styles/tokens.css";
import "./styles/common.css";
import "./styles/layout.css";
import "./styles/App.css";
import ReactDOM from "react-dom/client";
import HomepagePage from "./pages/HomePage";
import LoginPage from "./pages/LoginPage";
import DashboardPage from "./pages/DashboardPage";
import PublicDashboard from "./pages/PublicDashboardPage";
import { initXamppSync, subscribeXamppSyncStatus } from "./services/xamppSync";

function XamppSyncRoot({ children, hideFloatingBadge = false }) {
  const [remoteRevision, setRemoteRevision] = useState(0);
  const [syncStatus, setSyncStatus] = useState({ connected: false, engine: "offline" });
  const [minimized, setMinimized] = useState(false);

  useEffect(() => {
    const unsub = subscribeXamppSyncStatus((st) => setSyncStatus({ ...st }));
    const handleRemoteUpdate = () => {
      // Soft re-mount / refresh active view when another browser or device pushes new data
      setRemoteRevision((prev) => prev + 1);
    };
    window.addEventListener("turotugma:xampp-remote-update", handleRemoteUpdate);
    return () => {
      unsub();
      window.removeEventListener("turotugma:xampp-remote-update", handleRemoteUpdate);
    };
  }, []);

  const isMysql = syncStatus.connected && syncStatus.engine === "mysql";
  const isApacheOnly = syncStatus.connected && syncStatus.engine !== "mysql";

  return (
    <>
      <div key={remoteRevision} style={{ display: "contents" }}>
        {children}
      </div>

      {/* Subtle XAMPP Multi-Device Sync Indicator Pill (Hidden on Dashboard where docked in Sidebar, and during Print) */}
      {!hideFloatingBadge && (
        <div
          className={`no-print tt-sync-pill ${
            isMysql ? "tt-sync-pill--mysql" : isApacheOnly ? "tt-sync-pill--apache" : "tt-sync-pill--offline"
          }`}
          onClick={() => setMinimized((m) => !m)}
          title={
            isMysql
              ? "Connected to XAMPP MySQL (turotugma_db). All browsers & devices on this Wi-Fi share live data. Click to minimize."
              : isApacheOnly
                ? "Connected to XAMPP Apache (File Sync). Start MySQL in XAMPP Control Panel for phpMyAdmin tables."
                : "XAMPP Apache is offline. Open XAMPP Control Panel and start Apache & MySQL to sync across browsers and devices."
          }
          style={{ padding: minimized ? "6px 9px" : "6px 12px" }}
        >
          <span
            className="tt-sync-dot"
            style={{
              background: isMysql ? "#22c55e" : isApacheOnly ? "#38bdf8" : "#f59e0b",
              boxShadow: isMysql ? "0 0 8px #22c55e" : isApacheOnly ? "0 0 8px #38bdf8" : "none",
            }}
          />
          {!minimized && (
            <span>
              {isMysql
                ? "XAMPP MySQL Connected • Live LAN Sync"
                : isApacheOnly
                  ? "XAMPP Apache Sync Active (Start MySQL for DB)"
                  : "Local Browser Only (Start XAMPP to Sync)"}
            </span>
          )}
        </div>
      )}
    </>
  );
}

const root = ReactDOM.createRoot(document.getElementById("root"));

const pathname = window.location.pathname;
const isLoginPage = pathname === "/login";
const isDashboardPage = pathname === "/dashboard";
const isPublicDashboardPage = pathname === "/public-dashboard";

initXamppSync().finally(() => {
  root.render(
    <React.StrictMode>
      <XamppSyncRoot hideFloatingBadge={isDashboardPage || isPublicDashboardPage}>
        {isLoginPage ? (
          <LoginPage />
        ) : isDashboardPage ? (
          <DashboardPage view="dashboard" />
        ) : isPublicDashboardPage ? (
          <PublicDashboard />
        ) : (
          <HomepagePage />
        )}
      </XamppSyncRoot>
    </React.StrictMode>
  );
});
