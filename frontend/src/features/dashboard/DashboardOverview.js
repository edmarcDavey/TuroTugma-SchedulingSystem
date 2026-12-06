/**
 * @file features/dashboard/DashboardOverview.js
 * @module features/dashboard/DashboardOverview
 * @description Admin landing dashboard with 6-step prerequisite gating, KPI cards, and workload charts.
 */

import { useEffect, useState } from "react";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  ArcElement,
  BarElement,
  Filler,
  Tooltip,
  Legend,
} from "chart.js";
import { Bar, Doughnut } from "react-chartjs-2";
import { getDashboardAnalyticsPayload, toDashboardViewModel } from "../../utils/analyticsData";
import "../../styles/dashboard-modules.css";

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, ArcElement, BarElement, Filler, Tooltip, Legend);

function navigateToDashboardUrl(url) {
  if (typeof window === "undefined") return;
  window.history.pushState({}, "", url);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export default function DashboardOverview() {
  const [analytics, setAnalytics] = useState(() => toDashboardViewModel(getDashboardAnalyticsPayload()));

  useEffect(() => {
    function refreshData() {
      setAnalytics(toDashboardViewModel(getDashboardAnalyticsPayload()));
    }

    window.addEventListener("turotugma:schedule-updated", refreshData);
    window.addEventListener("turotugma:faculty-updated", refreshData);
    window.addEventListener("turotugma_faculty_updated", refreshData);
    window.addEventListener("turotugma:subjects-updated", refreshData);
    window.addEventListener("turotugma_subjects_updated", refreshData);
    window.addEventListener("turotugma:sections-updated", refreshData);
    window.addEventListener("turotugma_sections_updated", refreshData);
    window.addEventListener("turotugma:config-updated", refreshData);
    window.addEventListener("turotugma_config_updated", refreshData);
    window.addEventListener("turotugma_schedule_configurations_updated", refreshData);
    window.addEventListener("turotugma:profile-updated", refreshData);
    window.addEventListener("turotugma:xampp-remote-update", refreshData);
    window.addEventListener("storage", refreshData);

    return () => {
      window.removeEventListener("turotugma:schedule-updated", refreshData);
      window.removeEventListener("turotugma:faculty-updated", refreshData);
      window.removeEventListener("turotugma_faculty_updated", refreshData);
      window.removeEventListener("turotugma:subjects-updated", refreshData);
      window.removeEventListener("turotugma_subjects_updated", refreshData);
      window.removeEventListener("turotugma:sections-updated", refreshData);
      window.removeEventListener("turotugma_sections_updated", refreshData);
      window.removeEventListener("turotugma:config-updated", refreshData);
      window.removeEventListener("turotugma_config_updated", refreshData);
      window.removeEventListener("turotugma_schedule_configurations_updated", refreshData);
      window.removeEventListener("turotugma:profile-updated", refreshData);
      window.removeEventListener("turotugma:xampp-remote-update", refreshData);
      window.removeEventListener("storage", refreshData);
    };
  }, []);

  const loadSummary = analytics.loadSummary || { total: 0, balanced: 0, underload: 0, unassigned: 0, overload: 0 };
  const totalTeachersForPct = Math.max(loadSummary.total, 1);
  const loadLegendItems = [
    {
      label: "Balanced (Target Load)",
      count: loadSummary.balanced,
      pct: Math.round((loadSummary.balanced / totalTeachersForPct) * 100),
      color: "#3B4197",
    },
    {
      label: "Underload (< 15h)",
      count: loadSummary.underload,
      pct: Math.round((loadSummary.underload / totalTeachersForPct) * 100),
      color: "#818cf8",
    },
    {
      label: "Unassigned (0h)",
      count: loadSummary.unassigned,
      pct: Math.round((loadSummary.unassigned / totalTeachersForPct) * 100),
      color: "#cbd5e1",
    },
    {
      label: "Overload (> Limit)",
      count: loadSummary.overload,
      pct: Math.round((loadSummary.overload / totalTeachersForPct) * 100),
      color: "#ef4444",
    },
  ];

  const departments = Array.isArray(analytics.departmentBreakdown) ? analytics.departmentBreakdown : [];

  const teachersCount = Number(analytics.metrics?.[0]?.value) || 0;
  const sectionsCount = Number(analytics.metrics?.[1]?.value) || 0;
  const subjectsCount = Number(analytics.metrics?.[2]?.value) || 0;
  const conflictsCount = Number(analytics.metrics?.[3]?.value) || 0;

  const publishedRow = (analytics.scheduleStatusRows || []).find((r) => r.label === "Published");
  const versionRow = (analytics.scheduleStatusRows || []).find((r) => r.label === "Current Version");
  const lastUpdatedRow = (analytics.scheduleStatusRows || []).find((r) => r.label === "Last Updated");
  const versionText = versionRow?.value && versionRow.value !== "No draft" ? versionRow.value : "";
  const lastUpdatedText =
    lastUpdatedRow?.value && lastUpdatedRow.value !== "No data yet" && lastUpdatedRow.value !== "Based on current records"
      ? lastUpdatedRow.value
      : "";

  // Check localStorage scoped by offeredLevels so Step 5 & Step 6 update live accurately
  let hasStoredPublished = false;
  let hasStoredDraft = false;
  const offeredLevels = analytics.offeredLevels || "both";
  const isLevelAllowed = (st) => {
    if (!offeredLevels || offeredLevels === "both") return true;
    const isShs = String(st || "").trim().toLowerCase().startsWith("shs");
    return offeredLevels === "jhs_only" ? !isShs : isShs;
  };
  try {
    const pubRaw = window.localStorage.getItem("turotugma_published_schedules");
    if (pubRaw) {
      const parsedPub = JSON.parse(pubRaw);
      if (parsedPub && typeof parsedPub === "object") {
        hasStoredPublished = Object.entries(parsedPub).some(
          ([k, item]) =>
            item &&
            isLevelAllowed(item.scheduleType || k) &&
            item.assignments &&
            Object.keys(item.assignments).length > 0
        );
      }
    }
    const draftsRaw = window.localStorage.getItem("turotugma_schedule_drafts");
    if (draftsRaw) {
      const parsedDrafts = JSON.parse(draftsRaw);
      if (Array.isArray(parsedDrafts)) {
        hasStoredDraft = parsedDrafts.some(
          (d) =>
            isLevelAllowed(d?.scheduleType || d?.schedule?.scheduleType) &&
            ((d?.schedule?.assignments && Object.keys(d.schedule.assignments).length > 0) ||
              (d?.assignments && Object.keys(d.assignments).length > 0))
        );
      }
    }
  } catch {
    // ignore
  }

  const isPublished =
    hasStoredPublished ||
    String(publishedRow?.value || "").toLowerCase() === "yes" ||
    String(versionRow?.value || "").toLowerCase().includes("published");

  const hasDraftOrPublished =
    isPublished ||
    hasStoredDraft ||
    (versionRow?.value &&
      versionRow.value !== "None" &&
      versionRow.value !== "No draft" &&
      versionRow.value !== "No Active Draft");

  const canGenerateSchedule = sectionsCount > 0 && subjectsCount > 0 && teachersCount > 0;
  const missingPrereqs = [
    sectionsCount === 0 ? "sections" : null,
    subjectsCount === 0 ? "subjects" : null,
    teachersCount === 0 ? "faculty" : null,
  ].filter(Boolean);

  const workflowSteps = [
    {
      num: 1,
      title: "School & Bell Config",
      detail: "Identity, periods & DO 005 rules",
      ready: true,
      locked: false,
      url: "/dashboard?tab=school-profile",
    },
    {
      num: 2,
      title: "Sections & Themes",
      detail: sectionsCount > 0 ? `${sectionsCount} Sections configured` : "Add sections & naming themes",
      ready: sectionsCount > 0,
      locked: false,
      url: "/dashboard?tab=sections",
    },
    {
      num: 3,
      title: "Curriculum Subjects",
      detail: subjectsCount > 0 ? `${subjectsCount} Subjects in catalog` : "Configure subjects catalog",
      ready: subjectsCount > 0,
      locked: false,
      url: "/dashboard?tab=subjects",
    },
    {
      num: 4,
      title: "Faculty Roster",
      detail: teachersCount > 0 ? `${teachersCount} Teachers profiled` : "Add or import faculty",
      ready: teachersCount > 0,
      locked: false,
      url: "/dashboard?tab=faculty",
    },
    {
      num: 5,
      title: "Generate Schedule",
      locked: !canGenerateSchedule,
      detail: !canGenerateSchedule
        ? `Requires ${missingPrereqs.join(", ")}`
        : hasDraftOrPublished && conflictsCount === 0
          ? `${versionText ? `${versionText} • ` : ""}Conflict-free`
          : conflictsCount > 0
            ? `${versionText ? `${versionText} • ` : ""}${conflictsCount} conflict(s) to resolve`
            : "Run automated generator",
      ready: Boolean(canGenerateSchedule && hasDraftOrPublished && conflictsCount === 0),
      url: "/dashboard?tab=schedule-generator",
    },
    {
      num: 6,
      title: "Publish Timetables",
      locked: !canGenerateSchedule || !hasDraftOrPublished,
      detail: !canGenerateSchedule
        ? "Complete setup & generate first"
        : isPublished
          ? `Published & live${lastUpdatedText ? ` (${lastUpdatedText})` : ""}`
          : hasDraftOrPublished
            ? `Ready to publish${lastUpdatedText ? ` (${lastUpdatedText})` : ""}`
            : "Generate a schedule first",
      ready: Boolean(canGenerateSchedule && isPublished),
      url: "/dashboard?tab=time-tables",
    },
  ];

  const firstNextStep = workflowSteps.find((s) => !s.ready && !s.locked) || null;
  const completedStepsCount = workflowSteps.filter((s) => s.ready).length;
  const [showPipeline, setShowPipeline] = useState(true);

  return (
    <>
      <div className="tt-flex-start-between" style={{ marginBottom: 16 }}>
        <div>
          <h1 className="tt-page-title">Admin Dashboard</h1>
          <p style={{ margin: "6px 0 0", color: "#5b6787", fontSize: 14 }}>
            Monitor schedule health and manage core school data from one place.
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => setShowPipeline((prev) => !prev)}
            style={{
              height: 38,
              padding: "0 14px",
              borderRadius: 9,
              border: "1px solid #c7d2fe",
              background: showPipeline ? "#eef2ff" : "#ffffff",
              color: "#3B4197",
              fontSize: 12.5,
              fontWeight: 700,
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <span>Scheduling Pipeline ({completedStepsCount}/6 Ready)</span>
            <span style={{ fontSize: 11 }}>{showPipeline ? "▲" : "▼"}</span>
          </button>

          <a
            href="/public-dashboard"
            style={{
              height: 38,
              padding: "0 16px",
              borderRadius: 9,
              border: "none",
              background: "linear-gradient(135deg, #3B4197 0%, #2563eb 100%)",
              color: "#ffffff",
              fontSize: 12.5,
              fontWeight: 700,
              textDecoration: "none",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              boxShadow: "0 4px 12px rgba(59, 65, 151, 0.2)",
            }}
          >
            <span>Public / Teacher Timetable Portal</span>
            <span>↗</span>
          </a>
        </div>
      </div>

      {/* GUIDED 6-STEP OPERATIONAL SCHEDULING PIPELINE */}
      {showPipeline && (
        <div
          style={{
            background: "#ffffff",
            border: "1px solid #dce5ff",
            borderRadius: 14,
            padding: "14px 18px",
            marginBottom: 18,
            boxShadow: "0 2px 10px rgba(31, 44, 111, 0.04)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: 12.5, fontWeight: 800, color: "#1f2c6f", textTransform: "uppercase", letterSpacing: 0.5 }}>
                Guided School Year Scheduling Workflow
              </span>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  padding: "2px 9px",
                  borderRadius: 999,
                  background: completedStepsCount === 6 ? "#dcfce7" : "#fef3c7",
                  color: completedStepsCount === 6 ? "#166534" : "#92400e",
                }}
              >
                {completedStepsCount === 6 ? "All 6 Operational Stages Complete" : `${6 - completedStepsCount} Stage(s) Remaining`}
              </span>
            </div>
            <span style={{ fontSize: 11.5, color: "#64748b" }}>
              Click any stage below to jump directly to that module
            </span>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
            {workflowSteps.map((step) => {
              const isNextStep = Boolean(firstNextStep && step.num === firstNextStep.num);
              const badgeText = step.ready
                ? "READY"
                : step.locked
                  ? "LOCKED"
                  : isNextStep
                    ? "NEXT"
                    : "PENDING";
              const cardBorder = step.ready
                ? "1px solid #bbf7d0"
                : isNextStep
                  ? "1.5px solid #f59e0b"
                  : step.locked
                    ? "1px solid #e2e8f0"
                    : "1px solid #cbd5e1";
              const cardBg = step.ready
                ? "#f8fafc"
                : isNextStep
                  ? "#fffbeb"
                  : step.locked
                    ? "#f8fafc"
                    : "#ffffff";
              const stepColor = step.ready
                ? "#3B4197"
                : isNextStep
                  ? "#b45309"
                  : step.locked
                    ? "#94a3b8"
                    : "#475569";
              const badgeStyle = step.ready
                ? { background: "#dcfce7", color: "#166534" }
                : step.locked
                  ? { background: "#f1f5f9", color: "#64748b" }
                  : isNextStep
                    ? { background: "#fef3c7", color: "#92400e" }
                    : { background: "#eef2ff", color: "#475569" };
              const targetUrl = step.locked ? (firstNextStep?.url || step.url) : step.url;

              return (
              <div
                key={step.num}
                role="button"
                tabIndex={0}
                title={
                  step.locked && firstNextStep
                    ? `Locked — complete ${missingPrereqs.join(", ")} first (opens ${firstNextStep.title})`
                    : step.detail
                }
                onClick={() => navigateToDashboardUrl(targetUrl)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") navigateToDashboardUrl(targetUrl);
                }}
                style={{
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: cardBorder,
                  background: cardBg,
                  opacity: step.locked ? 0.72 : 1,
                  cursor: "pointer",
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                  transition: "all 0.15s ease",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span style={{ fontSize: 10.5, fontWeight: 800, color: stepColor }}>
                    STEP {step.num}
                  </span>
                  <span
                    style={{
                      fontSize: 9.5,
                      fontWeight: 800,
                      padding: "1px 6px",
                      borderRadius: 999,
                      ...badgeStyle,
                    }}
                  >
                    {badgeText}
                  </span>
                </div>
                <div style={{ fontSize: 12.5, fontWeight: 800, color: step.locked ? "#64748b" : "#1e293b" }}>
                  {step.title}
                </div>
                <div style={{ fontSize: 11, color: "#64748b", lineHeight: 1.3 }}>
                  {step.detail}
                </div>
              </div>
              );
            })}
          </div>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 14, marginBottom: 18 }}>
        {analytics.metrics.map((metric) => (
          <MetricCard
            key={metric.label}
            label={metric.label}
            value={metric.value}
            subtitle={metric.subtitle}
            offeredLevels={analytics.offeredLevels}
            assignmentBreakdown={metric.assignmentBreakdown}
            sectionBreakdown={metric.sectionBreakdown}
            subjectBreakdown={metric.subjectBreakdown}
            conflictBreakdown={metric.conflictBreakdown}
          />
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(310px, 1fr))", gap: 14, marginBottom: 18, alignItems: "stretch" }}>
        <div className="tt-panel">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 16, color: "#1f2c6f" }}>Teacher Load Distribution</h2>
              <span style={{ fontSize: 11, color: "#64748b", fontWeight: 500 }}>
                DepEd DO 005, s. 2024 • Balanced • Underload • Unassigned • Overload
              </span>
            </div>
            <span
              style={{ color: "#3B4197", fontSize: 12, cursor: "pointer", fontWeight: 700, background: "#e0e7ff", padding: "4px 10px", borderRadius: 6 }}
              onClick={() => navigateToDashboardUrl("/dashboard?tab=faculty")}
              tabIndex={0}
              role="button"
              aria-label="View Faculty Directory"
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") navigateToDashboardUrl("/dashboard?tab=faculty");
              }}
            >
              Faculty Directory →
            </span>
          </div>

          <div style={{ marginTop: 14, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 18, alignItems: "center", minHeight: 215 }}>
            <div style={{ position: "relative", height: 185 }}>
              {analytics?.charts?.teacherLoad ? (
                <Doughnut
                  data={analytics.charts.teacherLoad}
                  options={{
                    maintainAspectRatio: false,
                    cutout: "66%",
                    plugins: { legend: { display: false } },
                  }}
                />
              ) : null}
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  pointerEvents: "none",
                }}
              >
                <span style={{ fontSize: 22, fontWeight: 800, color: "#1f2c6f", lineHeight: 1 }}>
                  {loadSummary.total}
                </span>
                <span style={{ fontSize: 10, fontWeight: 700, color: "#64748b", textTransform: "uppercase", marginTop: 2 }}>
                  Teachers
                </span>
              </div>
            </div>

            <div style={{ display: "grid", gap: 8 }}>
              {loadLegendItems.map((item) => (
                <div
                  key={item.label}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "7px 10px",
                    borderRadius: 8,
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ width: 10, height: 10, borderRadius: 3, background: item.color, flexShrink: 0 }} />
                    <span style={{ fontSize: 12, fontWeight: 600, color: "#334155" }}>{item.label}</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 5 }}>
                    <span style={{ fontSize: 13, fontWeight: 800, color: "#1f2c6f" }}>{item.count}</span>
                    <span style={{ fontSize: 11, fontWeight: 600, color: "#64748b" }}>({item.pct}%)</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="tt-panel">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 16, color: "#1f2c6f" }}>Schedule Completion by Target</h2>
              <span style={{ fontSize: 11, color: "#64748b", fontWeight: 500 }}>
                Percentage of valid curriculum slots assigned
              </span>
            </div>
            <span
              style={{ color: "#3B4197", fontSize: 12, cursor: "pointer", fontWeight: 700, background: "#e0e7ff", padding: "4px 10px", borderRadius: 6 }}
              onClick={() => navigateToDashboardUrl("/dashboard?tab=schedule-generator")}
              tabIndex={0}
              role="button"
              aria-label="View Schedule Grid"
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") navigateToDashboardUrl("/dashboard?tab=schedule-generator");
              }}
            >
              Schedule Grid →
            </span>
          </div>
          <div style={{ marginTop: 14, height: 215 }}>
            {analytics?.charts?.scheduleCompletion ? (
              <Bar
                data={analytics.charts.scheduleCompletion}
                options={{
                  maintainAspectRatio: false,
                  plugins: { legend: { display: false } },
                  scales: {
                    y: {
                      beginAtZero: true,
                      max: 100,
                      ticks: { callback: (value) => `${value}%` },
                      grid: { color: "rgba(31,44,111,0.08)" },
                    },
                    x: { grid: { display: false } },
                  },
                }}
              />
            ) : null}
          </div>
        </div>
      </div>

      {/* Faculty Workload Distribution by Department / Subject Area */}
      <div className="tt-panel" style={{ marginBottom: 18 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 16, color: "#1f2c6f" }}>Teachers & Assigned Classes by Subject Area</h2>
            <span style={{ fontSize: 11.5, color: "#64748b", fontWeight: 500 }}>
              Active teacher workload distribution across subject departments ({loadSummary.total} active{loadSummary.unassigned > 0 ? ` • ${loadSummary.unassigned} unassigned` : ""})
            </span>
          </div>
          <span
            style={{
              color: "#3B4197",
              fontSize: 11.5,
              fontWeight: 700,
              background: "#eef2ff",
              border: "1px solid #c7d2fe",
              padding: "4px 10px",
              borderRadius: 99,
              whiteSpace: "nowrap",
            }}
          >
            {departments.reduce((sum, d) => sum + (Number(d.totalPeriods) || 0), 0)} Assigned Periods
          </span>
        </div>

        <div
          style={{
            marginTop: 14,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
            gap: 10,
          }}
        >
          {departments.map((dept) => (
            <div
              key={dept.key}
              style={{
                padding: "10px 12px",
                background: "#f8faff",
                border: "1px solid #d8e2fc",
                borderRadius: 10,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                <span style={{ fontSize: 11, fontWeight: 800, color: "#3B4197", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  {dept.label}
                </span>
                <span style={{ fontSize: 10.5, fontWeight: 700, color: "#4338ca", background: "#e0e7ff", padding: "1px 7px", borderRadius: 99 }}>
                  {dept.totalPeriods} Periods
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginTop: 4 }}>
                <span style={{ fontSize: 20, fontWeight: 800, color: "#1f2c6f" }}>{dept.count}</span>
                <span style={{ fontSize: 11.5, color: "#51608d", fontWeight: 600 }}>Teachers</span>
              </div>
              <div style={{ marginTop: 5, display: "flex", gap: 6, flexWrap: "wrap", fontSize: 10.5, fontWeight: 600 }}>
                <span style={{ color: "#3B4197" }}>{dept.balanced} Balanced</span>
                <span style={{ color: "#6366f1" }}>• {dept.underload} Underload</span>
                {dept.overload > 0 ? <span style={{ color: "#b91c1c" }}>• {dept.overload} Overload</span> : null}
                <span style={{ color: "#64748b" }}>• {dept.unassigned} Unassigned</span>
              </div>
            </div>
          ))}
        </div>

        <div style={{ marginTop: 14, height: 210 }}>
          {analytics?.charts?.departmentWorkload ? (
            <Bar
              data={analytics.charts.departmentWorkload}
              options={{
                maintainAspectRatio: false,
                plugins: { legend: { position: "top", labels: { boxWidth: 12, color: "#334170" } } },
                scales: {
                  x: { stacked: true, grid: { display: false } },
                  y: { stacked: true, beginAtZero: true, grid: { color: "rgba(31,44,111,0.08)" } },
                },
              }}
            />
          ) : null}
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 14 }}>
        <UnresolvedConflictsCard conflicts={analytics.conflicts || []} />
      </div>
    </>
  );
}


function MetricCard({
  label,
  value,
  subtitle,
  offeredLevels = "both",
  assignmentBreakdown: breakdown,
  sectionBreakdown,
  subjectBreakdown,
  conflictBreakdown,
}) {
  const barTotal = breakdown ? Math.max(Number(breakdown.total) || 0, 1) : 1;
  const sectionTotal = sectionBreakdown ? Math.max(Number(sectionBreakdown.total) || 0, 1) : 1;
  const subjectTotal = subjectBreakdown ? Math.max(Number(value) || 0, 1) : 1;
  const conflictTotal = conflictBreakdown ? Math.max(Number(conflictBreakdown.total) || 0, 1) : 1;
  const shsTrackSum = subjectBreakdown?.shsTracks
    ? Object.values(subjectBreakdown.shsTracks).reduce((acc, v) => acc + (Number(v) || 0), 0)
    : 0;

  return (
    <div
      style={{
        background: "#ffffff",
        border: "1px solid #e3e7ef",
        borderRadius: 12,
        padding: 14,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      <div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
          <p style={{ margin: 0, color: "#66739a", fontSize: 12, fontWeight: 600 }}>{label}</p>
          {subtitle ? (
            <span
              style={{
                fontSize: 10,
                fontWeight: 700,
                padding: "2px 6px",
                borderRadius: 999,
                background: conflictBreakdown
                  ? Number(value) === 0
                    ? "#dcfce7"
                    : "#fee2e2"
                  : "#eef2ff",
                color: conflictBreakdown
                  ? Number(value) === 0
                    ? "#166534"
                    : "#991b1b"
                  : "#3B4197",
                whiteSpace: "nowrap",
              }}
            >
              {subtitle}
            </span>
          ) : null}
        </div>
        <p style={{ margin: "6px 0 0", color: "#1f2c6f", fontSize: 26, fontWeight: 800 }}>{value}</p>
      </div>

      {breakdown ? (
        <div style={{ marginTop: 10, display: "grid", gap: 6 }}>
          {offeredLevels !== "shs_only" && (
            <MiniBarRow label="JHS" value={breakdown.jhs} total={barTotal} color="#3B4197" />
          )}
          {offeredLevels !== "jhs_only" && (
            <MiniBarRow label="SHS" value={breakdown.shs} total={barTotal} color="#6f7dd4" />
          )}
          {offeredLevels === "both" && (
            <MiniBarRow label="Both" value={breakdown.both} total={barTotal} color="#8fa0f1" />
          )}
        </div>
      ) : null}

      {sectionBreakdown ? (
        <div
          style={{
            marginTop: 10,
            display: "grid",
            gridTemplateColumns: offeredLevels === "both" ? "1fr 1fr" : "1fr",
            columnGap: 12,
            rowGap: 6,
          }}
        >
          {offeredLevels !== "shs_only" && (
            <>
              <MiniBarRow label="G7" value={sectionBreakdown.g7} total={sectionTotal} color="#3B4197" />
              <MiniBarRow label="G8" value={sectionBreakdown.g8} total={sectionTotal} color="#4a56ad" />
              <MiniBarRow label="G9" value={sectionBreakdown.g9} total={sectionTotal} color="#5968c2" />
              <MiniBarRow label="G10" value={sectionBreakdown.g10} total={sectionTotal} color="#6f7dd4" />
            </>
          )}
          {offeredLevels !== "jhs_only" && (
            <>
              <MiniBarRow label="G11" value={sectionBreakdown.g11} total={sectionTotal} color="#8591e3" />
              <MiniBarRow label="G12" value={sectionBreakdown.g12} total={sectionTotal} color="#9ca6ee" />
            </>
          )}
        </div>
      ) : null}

      {subjectBreakdown ? (
        <div style={{ marginTop: 10, display: "grid", gap: 6 }}>
          {offeredLevels !== "shs_only" && (
            <>
              <MiniBarRow label="JHS Core" value={subjectBreakdown.jhsCore} total={subjectTotal} color="#3B4197" labelWidth={62} />
              <MiniBarRow label="JHS Spec" value={subjectBreakdown.jhsSpecialized} total={subjectTotal} color="#5968c2" labelWidth={62} />
            </>
          )}
          {offeredLevels !== "jhs_only" && (
            <>
              <MiniBarRow label="SHS Core" value={subjectBreakdown.shsCore} total={subjectTotal} color="#6f7dd4" labelWidth={62} />
              <MiniBarRow label="SHS Track" value={shsTrackSum} total={subjectTotal} color="#8fa0f1" labelWidth={62} />
            </>
          )}
        </div>
      ) : null}

      {conflictBreakdown ? (
        <div style={{ marginTop: 10, display: "grid", gap: 6 }}>
          <MiniBarRow
            label="Overlaps"
            value={conflictBreakdown.teacherOverlaps}
            total={conflictTotal}
            color={conflictBreakdown.teacherOverlaps > 0 ? "#ef4444" : "#cbd5e1"}
            labelWidth={62}
          />
          <MiniBarRow
            label="Quotas"
            value={conflictBreakdown.quotaIssues}
            total={conflictTotal}
            color={conflictBreakdown.quotaIssues > 0 ? "#f59e0b" : "#cbd5e1"}
            labelWidth={62}
          />
          <MiniBarRow
            label="Rules"
            value={conflictBreakdown.restrictionIssues}
            total={conflictTotal}
            color={conflictBreakdown.restrictionIssues > 0 ? "#e11d48" : "#cbd5e1"}
            labelWidth={62}
          />
        </div>
      ) : null}
    </div>
  );
}

function MiniBarRow({ label, value, total, color, labelWidth = 34 }) {
  const safeTotal = Math.max(Number(total) || 0, 1);
  const widthPercent = Math.max(0, Math.min(100, (Number(value) / safeTotal) * 100));

  return (
    <div style={{ display: "grid", gridTemplateColumns: `${labelWidth}px 1fr 24px`, alignItems: "center", gap: 6 }}>
      <span style={{ color: "#65739a", fontSize: 11, fontWeight: 600, whiteSpace: "nowrap" }}>{label}</span>
      <div style={{ height: 6, borderRadius: 999, overflow: "hidden", background: "#eef2fb" }}>
        <div style={{ width: `${widthPercent}%`, height: "100%", background: color }} />
      </div>
      <span style={{ color: "#65739a", fontSize: 11, textAlign: "right", fontWeight: 600 }}>{value}</span>
    </div>
  );
}

// Quick Actions and redundant Schedule Status card removed

function UnresolvedConflictsCard({ conflicts = [] }) {
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 3;
  const totalItems = conflicts.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));

  // Reset page if conflicts change and current page is out of range
  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(1);
    }
  }, [totalPages, currentPage]);

  const startIndex = (currentPage - 1) * itemsPerPage;
  const currentItems = conflicts.slice(startIndex, startIndex + itemsPerPage);

  return (
    <div
      style={{
        background: "#ffffff",
        border: "1px solid #e3e7ef",
        borderRadius: 14,
        padding: 16,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        minHeight: 240,
      }}
    >
      <div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <h2 style={{ margin: 0, fontSize: 16, color: "#1f2c6f" }}>Unresolved Conflicts</h2>
            {totalItems > 0 ? (
              <span
                style={{
                  background: "#fee2e2",
                  color: "#b91c1c",
                  fontSize: 11,
                  fontWeight: 700,
                  padding: "2px 8px",
                  borderRadius: 999,
                }}
              >
                {totalItems} {totalItems === 1 ? "Issue" : "Issues"}
              </span>
            ) : (
              <span
                style={{
                  background: "#e0e7ff",
                  color: "#3B4197",
                  fontSize: 11,
                  fontWeight: 700,
                  padding: "2px 8px",
                  borderRadius: 999,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                All Clear
              </span>
            )}
          </div>

          <span
            style={{
              color: "#3B4197",
              fontSize: 12,
              cursor: "pointer",
              fontWeight: 600,
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
            }}
            onClick={() => navigateToDashboardUrl("/dashboard?tab=schedule-generator#conflicts-card")}
            tabIndex={0}
            role="button"
            aria-label="Resolve Conflicts in Generator"
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                navigateToDashboardUrl("/dashboard?tab=schedule-generator#conflicts-card");
              }
            }}
          >
            Resolve in Generator →
          </span>
        </div>

        <p style={{ margin: "6px 0 0", color: "#5f6b8f", fontSize: 13 }}>
          Conflict detection checks teacher overlaps, unavailable periods, and subject duplications.
        </p>

        {totalItems === 0 ? (
          <div
            style={{
              marginTop: 14,
              padding: 16,
              background: "#f0f4ff",
              border: "1px solid #c2cefd",
              borderRadius: 10,
              color: "#1f2c6f",
              fontSize: 13,
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontWeight: 500,
            }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#3B4197" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
              <polyline points="22 4 12 14.01 9 11.01" />
            </svg>
            No unresolved conflicts detected across active schedule drafts.
          </div>
        ) : (
          <div style={{ marginTop: 12, display: "grid", gap: 8 }}>
            {currentItems.map((item, idx) => (
              <div
                key={item + idx}
                style={{
                  border: "1px solid #fecaca",
                  borderLeft: "4px solid #ef4444",
                  borderRadius: 8,
                  background: "#fff7f8",
                  padding: "9px 12px",
                  color: "#991b1b",
                  fontSize: 12.5,
                  fontWeight: 600,
                  lineHeight: 1.4,
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 8,
                }}
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#dc2626"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={{ flexShrink: 0, marginTop: 2 }}
                >
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="8" x2="12" y2="12" />
                  <line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
                <span style={{ flex: 1 }}>{item}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {totalItems > itemsPerPage && (
        <div
          style={{
            marginTop: 14,
            paddingTop: 10,
            borderTop: "1px solid #f1f5f9",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span style={{ fontSize: 12, color: "#64748b", fontWeight: 500 }}>
            Showing <strong>{startIndex + 1}–{Math.min(startIndex + itemsPerPage, totalItems)}</strong> of <strong>{totalItems}</strong>
          </span>

          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              style={{
                border: "1px solid #cbd5e1",
                background: currentPage <= 1 ? "#f8fafc" : "#ffffff",
                color: currentPage <= 1 ? "#94a3b8" : "#3B4197",
                borderRadius: 6,
                padding: "3px 8px",
                fontSize: 11,
                fontWeight: 700,
                cursor: currentPage <= 1 ? "not-allowed" : "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
              }}
              title="Previous Page"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="15 18 9 12 15 6" />
              </svg>
              Prev
            </button>

            <span style={{ fontSize: 11, color: "#475569", fontWeight: 600, padding: "0 4px" }}>
              {currentPage} / {totalPages}
            </span>

            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              style={{
                border: "1px solid #cbd5e1",
                background: currentPage >= totalPages ? "#f8fafc" : "#ffffff",
                color: currentPage >= totalPages ? "#94a3b8" : "#3B4197",
                borderRadius: 6,
                padding: "3px 8px",
                fontSize: 11,
                fontWeight: 700,
                cursor: currentPage >= totalPages ? "not-allowed" : "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
              }}
              title="Next Page"
            >
              Next
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
