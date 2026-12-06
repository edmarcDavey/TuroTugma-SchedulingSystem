/**
 * @file features/homepage/HeroSection.js
 * @module features/homepage/HeroSection
 * @description Public hero banner with live featured section schedule, bell status, and KPI counters.
 */

import React, { useEffect, useState } from "react";
import { FaUser, FaSquare } from "react-icons/fa";
import { getLiveHomepageSnapshot, subscribeTurotugmaSync } from "../../utils/publicLiveData";
import "../../styles/homepage.css";

const MARQUEE_TAGS = [
  "DepEd MATATAG JHS Curriculum",
  "Strengthened SHS (DO 017)",
  "DepEd DO 005 Load Balancing",
  "SP-STEM • SPA • SPJ Programs",
  "Zero Double-Booking Engine",
  "Multi-Teacher Breakout Streams",
  "Pinch-Hit Finder & Official Memo PDF",
  "School Year Rollover & Historical Archives",
  "Official DepEd A4 Timetable PDF Export",
];

export default function HeroSection() {
  const [snapshot, setSnapshot] = useState(() => getLiveHomepageSnapshot());

  useEffect(() => {
    let lastMinuteKey = "";
    const tick = () => {
      const now = new Date();
      const minuteKey = `${now.getDay()}-${now.getHours()}-${now.getMinutes()}`;
      if (minuteKey !== lastMinuteKey) {
        lastMinuteKey = minuteKey;
        setSnapshot(getLiveHomepageSnapshot(now));
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    const unsubscribe = subscribeTurotugmaSync(() => {
      setSnapshot(getLiveHomepageSnapshot(new Date()));
    });
    return () => {
      clearInterval(id);
      unsubscribe();
    };
  }, []);

  return (
    <section className="hero-background" style={{ minHeight: "100vh", paddingTop: 48, paddingBottom: 64 }}>
      <div style={{ maxWidth: 1200, margin: "0 auto", padding: "0 24px" }}>
        <div style={{ textAlign: "center", marginBottom: 24 }}>
          <div
            style={{
              display: "inline-block",
              background: "#eaf0fa",
              color: "#1a3a8c",
              borderRadius: 999,
              padding: "6px 18px",
              fontWeight: 700,
              fontSize: 13.5,
              border: "1px solid #c7d7f4",
            }}
          >
            {snapshot.schoolName} • S.Y. {snapshot.academicYear} · {snapshot.activeTerm}
          </div>
        </div>

        <div style={{ textAlign: "center", marginBottom: 28 }}>
          <h1 style={{ fontSize: "clamp(34px, 5vw, 50px)", fontWeight: 700, color: "#1a2536", margin: "0 0 10px", lineHeight: 1.15 }}>
            Smart Scheduling
            <br />
            <span style={{ fontFamily: "Georgia, serif", fontStyle: "italic", color: "#1a3a8c", fontWeight: 500 }}>
              for Every Teacher.
            </span>
          </h1>
          <p style={{ maxWidth: 640, margin: "0 auto", color: "#3a3a3a", fontSize: 17, lineHeight: 1.55 }}>
            TuroTugma auto-generates conflict-free timetables for Junior High and Senior High — respecting DepEd DO 005 teacher workloads, subject expertise, and period restrictions.
          </p>
        </div>

        <div style={{ display: "flex", justifyContent: "center", gap: 14, marginBottom: 40, flexWrap: "wrap" }}>
          <button
            type="button"
            style={{
              background: "#1a3a8c",
              color: "#fff",
              fontWeight: 700,
              fontSize: 15.5,
              border: "none",
              borderRadius: 10,
              padding: "14px 28px",
              cursor: "pointer",
              boxShadow: "0 4px 14px rgba(26, 58, 140, 0.2)",
            }}
            onClick={() => {
              window.location.href = "/public-dashboard";
            }}
          >
            ➔ View Public Timetables
          </button>
          <button
            type="button"
            onClick={() => {
              window.location.href = "/login";
            }}
            style={{
              background: "#fff",
              color: "#1a3a8c",
              fontWeight: 700,
              fontSize: 15.5,
              border: "2px solid #1a3a8c",
              borderRadius: 10,
              padding: "14px 28px",
              cursor: "pointer",
            }}
          >
            Staff Login
          </button>
        </div>

        {/* ── BENTO GRID ── */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
            gap: 28,
            margin: "36px auto 0 auto",
            maxWidth: 1200,
            width: "100%",
            alignItems: "stretch",
          }}
        >
          {/* LEFT: Section Timetable Card */}
          <div
            style={{
              background: "#fff",
              borderRadius: 20,
              boxShadow: "0 4px 24px rgba(26,37,54,0.07)",
              border: "1px solid #e3e7ef",
              overflow: "hidden",
              display: "flex",
              flexDirection: "column",
            }}
          >
            {/* Card Header */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "20px 24px",
                borderBottom: "1px solid #e3e7ef",
                flexWrap: "wrap",
                gap: 10,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 8,
                    background: "#1a3a8c",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <FaSquare style={{ color: "#eaf0fa", fontWeight: 700, fontSize: 15 }} />
                </div>
                <div>
                  <p style={{ fontSize: 14, fontWeight: 800, color: "#1a2536", margin: 0 }}>{snapshot.featuredSectionTitle}</p>
                  <p style={{ fontSize: 11, color: "#64748b", fontWeight: 600, margin: "2px 0 0" }}>
                    Adviser: {snapshot.featuredSectionAdviser}
                  </p>
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center" }}>
                <span
                  style={{
                    background: "#eaf0fa",
                    color: "#1a3a8c",
                    fontWeight: 700,
                    fontSize: 12,
                    borderRadius: 8,
                    padding: "4px 12px",
                  }}
                >
                  {snapshot.hasPublishedSchedule ? `${snapshot.featuredDay || "Monday"} Schedule` : "Not Published"}
                </span>
              </div>
            </div>

            {/* Mini schedule rows */}
            <div style={{ padding: "18px 22px", flex: 1 }}>
              {!snapshot.hasPublishedSchedule || snapshot.sectionRows.length === 0 ? (
                <div
                  style={{
                    padding: "28px 18px",
                    textAlign: "center",
                    background: "#f8fafc",
                    border: "1px dashed #cbd5e1",
                    borderRadius: 12,
                    color: "#475569",
                  }}
                >
                  <p style={{ margin: 0, fontSize: 13.5, fontWeight: 700, color: "#1a2536" }}>
                    No Published Timetable Live Yet
                  </p>
                  <p style={{ margin: "6px 0 0", fontSize: 12, color: "#64748b", lineHeight: 1.5 }}>
                    Once the Administrator publishes a schedule, this card displays the real daily periods, subjects, teachers, and configured bell times.
                  </p>
                </div>
              ) : (
                snapshot.sectionRows.map((row, i) => (
                  <div
                    key={i}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      background: row.color,
                      borderRadius: 12,
                      padding: "11px 16px",
                      marginBottom: 8,
                    }}
                  >
                    <span style={{ fontSize: 10.5, fontWeight: 700, color: "#475569", width: 118, flexShrink: 0, whiteSpace: "nowrap" }}>
                      {row.period}
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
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
                        {row.subject}
                      </p>
                      <p style={{ fontSize: 10.5, color: "#475569", fontWeight: 600, margin: 0 }}>{row.teacher}</p>
                    </div>
                    <span style={{ fontSize: 10.5, color: "#64748b", fontWeight: 600 }}>{row.section}</span>
                    {row.now && (
                      <span
                        style={{
                          fontSize: 9.5,
                          fontWeight: 800,
                          background: "#1a3a8c",
                          color: "#fff",
                          padding: "2px 8px",
                          borderRadius: 12,
                        }}
                      >
                        NOW
                      </span>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* RIGHT: Live Multi-Section Period Status + Real System KPIs */}
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            {/* Teacher Status Panel — Distinct Sections for the Display Period */}
            <div
              style={{
                background: "#1a3a8c",
                borderRadius: 20,
                boxShadow: "0 4px 24px rgba(26,37,54,0.12)",
                flex: 1,
                color: "#fff",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  padding: "18px 24px 12px",
                  borderBottom: "1px solid rgba(255,255,255,0.1)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <div>
                  <p style={{ fontSize: 13.5, fontWeight: 700, color: "#ffffff", margin: 0 }}>
                    Current Assignment View · Live Across Sections
                  </p>
                  <p style={{ fontSize: 11, color: "#c7d7f4", fontWeight: 500, margin: "3px 0 0 0" }}>
                    {snapshot.hasPublishedSchedule
                      ? snapshot.bellStatus?.subtitle
                      : "No published schedule is currently active"}
                  </p>
                </div>
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 800,
                    background: !snapshot.hasPublishedSchedule
                      ? "rgba(255, 255, 255, 0.14)"
                      : snapshot.conflictsCount === 0
                      ? "rgba(34, 197, 94, 0.2)"
                      : "rgba(245, 158, 11, 0.25)",
                    color: !snapshot.hasPublishedSchedule
                      ? "#e2e8f0"
                      : snapshot.conflictsCount === 0
                      ? "#86efac"
                      : "#fde68a",
                    border: !snapshot.hasPublishedSchedule
                      ? "1px solid rgba(255, 255, 255, 0.25)"
                      : snapshot.conflictsCount === 0
                      ? "1px solid rgba(134, 239, 172, 0.4)"
                      : "1px solid rgba(253, 230, 138, 0.45)",
                    padding: "3px 8px",
                    borderRadius: 999,
                    whiteSpace: "nowrap",
                  }}
                >
                  {!snapshot.hasPublishedSchedule
                    ? "Not Published"
                    : snapshot.conflictsCount === 0
                    ? "0 Conflicts"
                    : `${snapshot.conflictsCount} Conflict${snapshot.conflictsCount === 1 ? "" : "s"}`}
                </span>
              </div>
              <div style={{ padding: "14px 18px" }}>
                {!snapshot.hasPublishedSchedule || snapshot.liveCards.length === 0 ? (
                  <div
                    style={{
                      padding: "24px 16px",
                      textAlign: "center",
                      background: "rgba(255,255,255,0.06)",
                      borderRadius: 12,
                      color: "#dbeafe",
                      fontSize: 12,
                      lineHeight: 1.5,
                    }}
                  >
                    {snapshot.hasPublishedSchedule
                      ? "No published classes are scheduled for this display period."
                      : "Publish a JHS or SHS schedule to view live teacher-to-section assignments."}
                  </div>
                ) : (
                  snapshot.liveCards.map((card, i) => (
                    <div
                      key={i}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        background: "rgba(255,255,255,0.06)",
                        borderRadius: 12,
                        padding: "11px 16px",
                        marginBottom: 8,
                      }}
                    >
                      <div
                        style={{
                          width: 28,
                          height: 28,
                          borderRadius: "50%",
                          background: "#eaf0fa",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        <FaUser style={{ color: "#1a3a8c", fontWeight: 700, fontSize: 13 }} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p
                          style={{
                            fontSize: 13,
                            fontWeight: 700,
                            color: "#ffffff",
                            margin: 0,
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {card.name}
                        </p>
                        <p style={{ fontSize: 10.5, color: "#c7d7f4", margin: 0 }}>{card.subject}</p>
                      </div>
                      <span
                        style={{
                          fontSize: 10.5,
                          color: "#ffffff",
                          background: "rgba(255,255,255,0.12)",
                          padding: "3px 9px",
                          borderRadius: 999,
                          fontWeight: 600,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {card.section}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Stats Row (Dynamically synced from active database) */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
              {[
                { label: "ACTIVE TEACHERS", value: snapshot.teachersCount },
                { label: "ACTIVE SECTIONS", value: snapshot.sectionsCount },
                { label: "SUBJECTS CATALOG", value: snapshot.subjectsCount },
                { label: "PUBLISHED CONFLICTS", value: snapshot.hasPublishedSchedule ? snapshot.conflictsCount : "—" },
              ].map((stat, i) => (
                <div
                  key={i}
                  style={{
                    background: "#fff",
                    borderRadius: 16,
                    boxShadow: "0 2px 8px rgba(26,37,54,0.07)",
                    border: "1px solid #e3e7ef",
                    padding: "14px 18px",
                  }}
                >
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      color: "#1a3a8c",
                      textTransform: "uppercase",
                      letterSpacing: 0.8,
                    }}
                  >
                    {stat.label}
                  </span>
                  <p style={{ fontSize: 26, fontWeight: 800, color: "#1a2536", margin: "4px 0 0 0" }}>{stat.value}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Seamless Single-Line Marquee Strip */}
        <div
          style={{
            marginTop: 44,
            padding: "14px 0",
            borderTop: "1px solid #e3e7ef",
            borderBottom: "1px solid #e3e7ef",
            overflow: "hidden",
            width: "100%",
          }}
        >
          <div
            style={{
              display: "flex",
              width: "max-content",
              gap: 36,
              animation: "turotugmaMarquee 34s linear infinite",
            }}
          >
            {[...MARQUEE_TAGS, ...MARQUEE_TAGS].map((item, i) => (
              <span
                key={i}
                style={{
                  fontSize: 13,
                  fontWeight: 700,
                  color: i % 2 === 1 ? "#3B4197" : "#1a3a8c",
                  whiteSpace: "nowrap",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#93c5fd" }} />
                {item}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
