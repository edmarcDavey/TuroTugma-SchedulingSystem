/**
 * @file features/homepage/FeaturesSection.js
 * @module features/homepage/FeaturesSection
 * @description System capabilities showcase comparing Admin Workspace and Intelligent Schedule Engine.
 */

import React from "react";
import { FaFolderOpen, FaClipboard, FaSchool, FaCogs, FaRobot, FaBolt, FaTrafficLight, FaBrain, FaUpload } from "react-icons/fa";
import "../../styles/homepage.css";

export default function FeaturesSection() {
  return (
    <section id="features" className="hero-background tt-hp-section">
      <div className="tt-hp-overlay" />
      <div className="tt-hp-container">
        <div className="tt-hp-center-head">
          <div className="tt-hp-eyebrow">
            ONE SYSTEM. COMPLETE CONTROL. CONFLICT-FREE SCHEDULING.
          </div>
          <h2 className="tt-hp-h2">
            Built for one powerful workspace,
            <br />
            <span className="tt-hp-h2-serif">
              managing everything in one system.
            </span>
          </h2>
          <p className="tt-hp-lead">
            The Administrator manages master data, configures DepEd DO 005 workload rules, generates conflict-free timetables, and publishes official schedules — all in one platform.
          </p>
        </div>
        <div className="tt-hp-cards-flex">
          {/* Data & Configuration Management Card */}
          <div className="tt-hp-feature-col tt-hp-feature-col--light">
            <div className="tt-flex-row" style={{ gap: 12, marginBottom: 18 }}>
              <span className="tt-hp-icon-pill">
                <FaFolderOpen />
              </span>
              <div>
                <div style={{ fontWeight: 700, fontSize: 18, color: "#1a2536" }}>Data & Configuration Management</div>
                <div style={{ fontSize: 13, color: "#1a3a8c", fontWeight: 600 }}>Administrator Workspace</div>
              </div>
            </div>
            <div className="tt-stack" style={{ gap: 14 }}>
              <FeatureItem
                icon={<FaClipboard />}
                title="Teacher Profiling & DO 005 Loads"
                desc="Manage faculty subject expertise, grade assignments, ancillary credits, unavailable periods, and statutory teaching load caps."
              />
              <FeatureItem
                icon={<FaSchool />}
                title="Section & Naming Themes"
                desc="Create Junior High (Regular, SP-STEM, SPA, SPJ) and Senior High sections with grade-level naming themes."
              />
              <FeatureItem
                icon={<FaFolderOpen />}
                title="Curriculum Subject Catalog"
                desc="Configure JHS MATATAG and Strengthened SHS subjects, preferred day/period placement locks, and multi-teacher breakouts."
              />
              <FeatureItem
                icon={<FaCogs />}
                title="Bell Schedules & School Year Rollover"
                desc="Define regular and shortened Friday sessions, break timings, signatories, and archive or carry over data to the next school year."
              />
            </div>
          </div>

          {/* Intelligent Schedule Engine Card */}
          <div className="tt-hp-feature-col tt-hp-feature-col--dark">
            <div className="tt-flex-row" style={{ gap: 12, marginBottom: 18 }}>
              <span className="tt-hp-icon-pill">
                <FaRobot />
              </span>
              <div>
                <div style={{ fontWeight: 700, fontSize: 18, color: "#fff" }}>Intelligent Schedule Engine</div>
                <div style={{ fontSize: 13, color: "#eaf0fa" }}>Automated & Manual Timetable Control</div>
              </div>
            </div>
            <div className="tt-stack" style={{ gap: 14 }}>
              <FeatureItem
                icon={<FaBolt />}
                title="Multi-Pass Automated Generation"
                desc="Generates 100% conflict-free timetables while consolidating plantilla loads and honoring fixed day/period subject locks."
                dark
              />
              <FeatureItem
                icon={<FaTrafficLight />}
                title="Interactive Conflict & Auto-Fix Panel"
                desc="Detects overlaps, quota shortfalls, or restricted periods in real time with 1-click automated resolution."
                dark
              />
              <FeatureItem
                icon={<FaBrain />}
                title="Pinch-Hit Finder & Official Memo"
                desc="Ranks available replacement teachers by subject, grade, and daily workload when faculty are absent and prints an A4 DepEd memo."
                dark
              />
              <FeatureItem
                icon={<FaUpload />}
                title="Official DepEd A4 Landscape PDF"
                desc="Publish master schedules to the live portal and export single-page A4 Classroom Programs and Teacher Timetables."
                dark
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function FeatureItem({ icon, title, desc, dark }) {
  return (
    <div className={`tt-hp-feature-item ${dark ? "tt-hp-feature-item--dark" : "tt-hp-feature-item--light"}`}>
      <span style={{ fontSize: 20, flexShrink: 0 }}>{icon}</span>
      <div style={{ flex: 1 }}>
        <div style={{ fontWeight: 700, fontSize: 15, color: dark ? "#fff" : "#1a2536" }}>{title}</div>
        <div style={{ fontSize: 13, color: dark ? "#eaf0fa" : "#3a3a3a", marginTop: 3, lineHeight: 1.45 }}>{desc}</div>
      </div>
    </div>
  );
}
