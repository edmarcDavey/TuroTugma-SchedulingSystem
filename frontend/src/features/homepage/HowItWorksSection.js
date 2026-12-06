/**
 * @file features/homepage/HowItWorksSection.js
 * @module features/homepage/HowItWorksSection
 * @description Three-step scheduling process guide displayed on the public homepage.
 */

import React from "react";
import { FaFolderOpen, FaBolt, FaTrafficLight } from "react-icons/fa";
import "../../styles/homepage.css";

export default function HowItWorksSection() {
  return (
    <section id="process" className="tt-hp-section tt-hp-section--tint">
      <div className="tt-hp-container">
        <div className="tt-hp-center-head">
          <div className="tt-hp-eyebrow">THE PROCESS</div>
          <div className="tt-hp-h2" style={{ marginBottom: 0 }}>From profiles to</div>
          <div className="tt-hp-h2 tt-hp-h2-serif">finalized timetable.</div>
        </div>
        <div className="tt-hp-cards-flex">
          <HowItWorksCard
            icon={<FaFolderOpen />}
            step="01"
            title="Profile Faculty, Sections & Subjects"
            desc="Import or add teacher specializations, grade assignments, and ancillary roles. Configure themed sections and curriculum subjects."
            bullets={[
              "Bulk Excel/CSV import for Teachers & Subjects",
              "Preferred day & period placement locks (e.g., HGP)",
              "DepEd DO 005 advisory & ancillary load credits",
            ]}
          />
          <HowItWorksCard
            icon={<FaBolt />}
            step="02"
            title="Generate the Schedule"
            desc="Run the multi-pass constraint engine to allocate subject slots per section, match qualified teachers, and prevent double-booking."
            bullets={[
              "Respects faculty & subject period restrictions",
              "SP-STEM, SPA breakout streams & SHS clusters",
              "Strict zero double-booking enforcement",
            ]}
          />
          <HowItWorksCard
            icon={<FaTrafficLight />}
            step="03"
            title="Publish, Export & Pinch-Hit"
            desc="Inspect or fine-tune cells inline, publish the master schedule to the live portal, export DepEd A4 PDFs, and assign pinch-hitters."
            bullets={[
              "Inline cell editor & 1-click conflict Auto-Fix",
              "Single-page A4 landscape DepEd PDF export",
              "Pinch-Hit Finder with formal A4 memorandum",
            ]}
          />
        </div>
      </div>
    </section>
  );
}

function HowItWorksCard({ icon, step, title, desc, bullets }) {
  return (
    <div className="tt-hp-step-card">
      <div className="tt-flex-between" style={{ marginBottom: 4 }}>
        <span className="tt-hp-icon-pill" style={{ fontSize: 20 }}>
          {icon}
        </span>
        <span className="tt-hp-step-num">{step}</span>
      </div>
      <div style={{ fontWeight: 700, fontSize: 18, color: "#1a2536" }}>{title}</div>
      <div style={{ fontSize: 14.5, color: "#3a3a3a", lineHeight: 1.5 }}>{desc}</div>
      <ul style={{ paddingLeft: 0, margin: "4px 0 0", color: "#3a3a3a", fontSize: 13.5, listStyle: "none", display: "grid", gap: 6 }}>
        {bullets.map((b, i) => (
          <li key={i} style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
            <span style={{ color: "#1a3a8c", fontSize: 15, fontWeight: 800, lineHeight: 1.3 }}>✓</span>
            <span>{b}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
