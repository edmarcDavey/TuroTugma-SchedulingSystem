/**
 * @file features/homepage/PublicDashboardPreview.js
 * @module features/homepage/PublicDashboardPreview
 * @description Interactive live class lookup preview widget embedded on the public homepage.
 */

import React, { useEffect, useState } from "react";
import { FaUser, FaSearch } from "react-icons/fa";
import { getLiveHomepageSnapshot, subscribeTurotugmaSync } from "../../utils/publicLiveData";
import "../../styles/homepage.css";

export default function PublicDashboardPreview() {
  const [snapshot, setSnapshot] = useState(() => getLiveHomepageSnapshot());
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    let lastMinuteKey = "";
    const sync = () => setSnapshot(getLiveHomepageSnapshot(new Date()));
    sync();
    const timer = setInterval(() => {
      const now = new Date();
      const key = `${now.getDay()}-${now.getHours()}-${now.getMinutes()}`;
      if (key !== lastMinuteKey) {
        lastMinuteKey = key;
        setSnapshot(getLiveHomepageSnapshot(now));
      }
    }, 1000);
    const unsubscribe = subscribeTurotugmaSync(sync);
    return () => {
      clearInterval(timer);
      unsubscribe();
    };
  }, []);

  const activeAssignments = snapshot.allActivePeriodAssignments || [];
  const matchingList = activeAssignments.filter((item) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      String(item.name || "").toLowerCase().includes(q) ||
      String(item.subject || "").toLowerCase().includes(q) ||
      String(item.section || "").toLowerCase().includes(q)
    );
  });
  const filteredList = matchingList.slice(0, 6);

  return (
    <section className="tt-hp-section tt-hp-section--white">
      <div className="tt-hp-preview-grid">
        {/* Left: Copy */}
        <div>
          <span className="tt-hp-eyebrow" style={{ display: "inline-block" }}>
            Public Access
          </span>
          <h2 className="tt-hp-h2" style={{ marginBottom: 0 }}>
            Teachers & students
            <br />
            <span className="tt-hp-h2-serif">see it live.</span>
          </h2>
          <p style={{ color: "#3a3a3a", fontSize: 16.5, margin: "16px 0 0 0", maxWidth: 480, lineHeight: 1.55 }}>
            No login required. The public dashboard displays every teacher&apos;s current class section assignment and the full published timetable — synchronized to the active school bell schedule.
          </p>
          <ul style={{ margin: "24px 0 28px 0", padding: 0, listStyle: "none", display: "grid", gap: 10 }}>
            {[
              "Live bell clock — automatically tracks the active period or break",
              "Inspect any weekday (Monday–Friday) or period with one click",
              "Search by teacher name, section, or subject",
              "Download official DepEd A4 landscape Section & Teacher PDFs",
            ].map((item, i) => (
              <li key={i} className="tt-flex-row" style={{ gap: 10, fontSize: 14.5, color: "#1a2536" }}>
                <span style={{ color: "#16a34a", fontSize: 16, fontWeight: 800 }}>✓</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <a href="/public-dashboard" className="tt-hp-cta-btn">
            <span style={{ fontSize: 18 }}>→</span> View Public Dashboard
          </a>
        </div>

        {/* Right: Preview Card */}
        <div>
          <div className="tt-hp-preview-card">
            {/* Header */}
            <div className="tt-hp-preview-card-head">
              <div>
                <p style={{ fontSize: 13.5, fontWeight: 700, color: "#ffffff", margin: 0 }}>Current Class Assignments</p>
                <p style={{ fontSize: 11, color: "#c7d7f4", fontWeight: 500, margin: "3px 0 0 0" }}>
                  {snapshot.hasPublishedSchedule
                    ? snapshot.bellStatus?.subtitle
                    : "No published schedule is live yet"}
                </p>
              </div>
              <div className="tt-flex-row" style={{ gap: 6 }}>
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    color: "#ffffff",
                    background: snapshot.hasPublishedSchedule ? "#1a3a8c" : "#334155",
                    border: "1px solid rgba(255,255,255,0.2)",
                    borderRadius: 8,
                    padding: "4px 10px",
                  }}
                >
                  {snapshot.hasPublishedSchedule ? snapshot.bellStatus?.badgeLabel || "Published" : "Not Published"}
                </span>
              </div>
            </div>

            {/* Search bar */}
            <div className="tt-hp-preview-search-wrap">
              <div className="tt-hp-preview-search-box">
                <span style={{ color: "#1a3a8c", fontSize: 14, display: "flex" }}>
                  <FaSearch />
                </span>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search teacher, section, subject…"
                  className="tt-hp-preview-search-input"
                />
              </div>
            </div>

            {/* Teacher list */}
            <div>
              {!snapshot.hasPublishedSchedule ? (
                <div style={{ padding: "24px", textAlign: "center", fontSize: 12.5, color: "#64748b", background: "#fff" }}>
                  No published schedule is live yet. Publish a schedule in the Admin Dashboard to view live teacher assignments.
                </div>
              ) : filteredList.length === 0 ? (
                <div style={{ padding: "20px 24px", textAlign: "center", fontSize: 12.5, color: "#64748b", background: "#fff" }}>
                  No matching teacher, subject, or section found.
                </div>
              ) : (
                <>
                  {filteredList.map((t, i) => (
                    <div
                      key={i}
                      className="tt-flex-between"
                      style={{
                        padding: "11px 24px",
                        borderBottom: i < filteredList.length - 1 ? "1px solid #e3e7ef" : "none",
                        background: "#ffffff",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                        <span className="tt-hp-preview-avatar">
                          <FaUser />
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <p
                            style={{
                              fontSize: 13,
                              fontWeight: 700,
                              color: "#1a2536",
                              margin: 0,
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}
                          >
                            {t.name}
                          </p>
                          <p style={{ fontSize: 11, color: "#64748b", fontWeight: 600, margin: 0 }}>{t.subject}</p>
                        </div>
                      </div>
                      <span className="tt-hp-preview-section-pill">
                        {t.section}
                      </span>
                    </div>
                  ))}
                  {matchingList.length > filteredList.length && (
                    <div
                      style={{
                        padding: "9px 24px",
                        borderTop: "1px solid #e3e7ef",
                        background: "#f8faff",
                        fontSize: 11.5,
                        color: "#475569",
                        fontWeight: 600,
                        textAlign: "center",
                      }}
                    >
                      Showing {filteredList.length} of {matchingList.length} active classes — view all in Public Dashboard
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
