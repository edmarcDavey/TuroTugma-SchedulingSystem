# TuroTugma — Codebase Architecture & Defense Lookup Guide

> **System:** TuroTugma Smart Scheduling System (Diadi National High School, School ID `300627`)  
> **Stack:** React 18 SPA (`frontend/`) + Standalone PHP 8 REST Sync API (`api/sync.php`, `api/export.php`) + MySQL (`turotugma_db`) with File & Offline Fallback.

---

## 1. Refactored Directory Tree

```
SchedulingSystem/
├── api/
│   ├── sync.php                       # XAMPP MySQL & Multi-Device LAN sync endpoint (+ archives_list/get/upsert/delete)
│   ├── export.php                     # Attachment download helper for Faculty Load Tracker (.xlsx/.csv)
│   ├── storage_fallback.json          # Automatic file-sync fallback when MySQL is stopped
│   └── archives_fallback/             # Per-year archive JSON fallback directory
├── database/
│   └── turotugma_db.sql               # Reference SQL schema
├── docs/
│   ├── USER_MANUAL.md                 # Complete 14-section Markdown administrator & user manual
│   ├── TUROTUGMA_User_Manual.pdf      # 20-page 8pt print manual with 14 embedded app screenshots
│   ├── TUROTUGMA_User_Manual.html     # Self-contained printable HTML version
│   ├── TUROTUGMA_ACM_Draft.pdf / .html
│   ├── TBI_Live_Demo_Script.pdf / .html
│   ├── TBI_Brief_Demo_Guide.pdf
│   ├── Project_Tech_Stack_Details.txt
│   └── CHANGELOG.md
├── sample-data/                       # DepEd MATATAG & DNHS Excel/CSV import templates & test datasets
├── scripts/                           # Dataset generation utility scripts
├── frontend/
│   ├── package.json                   # Self-contained React dependencies (react, chart.js, xlsx, html2pdf.js, react-icons)
│   ├── public/
│   │   ├── index.html                 # Clean HTML shell wired to TuroTugma favicons (zero inline <style>)
│   │   ├── favicon.png / favicon.ico  # Multi-size TuroTugma browser tab icon
│   │   └── *.svg / *.png / *.jpg      # DepEd seals, Bagong Pilipinas, Wordmark, DNHS Crest
│   └── src/
│       ├── index.js                   # Client-side path router, XamppSyncRoot, React 18 mount
│       ├── styles/                    # Unified CSS architecture (tokens + common + 1 stylesheet per module)
│       │   ├── tokens.css             # CSS variables (--tt-primary, --tt-navy, borders, status colors)
│       │   ├── common.css             # Shared cards, buttons (.tt-btn-*), inputs (.tt-input/.tt-select), badges, modals
│       │   ├── layout.css             # Header, Footer, Admin Sidebar & Public Portal shell layout
│       │   ├── homepage.css           # Public landing sections & marquee keyframes
│       │   ├── login.css              # Administrator Login styling
│       │   ├── dashboard-modules.css  # Shared DashboardOverview, Sections, Subjects grids & modals
│       │   ├── school-profile.css     # Profile tabs & level pills
│       │   ├── faculty.css            # Faculty directory responsive breakpoints & scrollbars
│       │   ├── schedule-generator.css # Schedule grid cell hover feedback
│       │   ├── timetables.css         # Official DepEd A4 Landscape print media rules
│       │   ├── substitute-finder.css  # Pinch-Hit A4 Portrait Formal Memorandum print rules
│       │   └── App.css                # Base typography & hero styles
│       ├── services/
│       │   ├── auth.js                # Admin login validation & session management
│       │   └── xamppSync.js           # Real-time localStorage <-> MySQL LAN polling & reset reconciliation
│       ├── utils/
│       │   ├── bellScheduleMath.js    # DepEd DO 012 / DO 005 blended-week bell calculation engine
│       │   ├── historicalSchoolYears.js # 40+ year archive engine, lazy MySQL sync & Rollover backup v2
│       │   ├── analyticsData.js       # Admin dashboard KPI & Chart.js dataset builder
│       │   └── publicLiveData.js      # Live bell clock evaluator & public snapshot provider
│       ├── components/common/
│       │   ├── Header.js
│       │   ├── Footer.js
│       │   └── DepEdSeals.js          # Official DepEd Seal, DO 001 Wordmark, Bagong Pilipinas, School Crest
│       ├── pages/
│       │   ├── HomePage.js            # /
│       │   ├── LoginPage.js           # /login
│       │   ├── PublicDashboardPage.js # /public-dashboard
│       │   └── DashboardPage.js       # /dashboard
│       └── features/
│           ├── homepage/              # HeroSection, FeaturesSection, HowItWorksSection, PublicDashboardPreview, CurrentAssignmentView, FinalTimeTables
│           ├── login/                 # LoginForm
│           └── dashboard/
│               ├── DashboardShell.js
│               ├── DashboardOverview.js
│               ├── SectionsManagement.js
│               ├── SectionScheduleView.js
│               ├── SubjectDistributionChecklist.js
│               ├── school-profile/    # defaults.js, PreviewComponents.js, SchoolProfileSettings.js
│               ├── subjects/          # subjectHelpers.js, SubjectRowParts.js, SubjectsManagement.js
│               ├── faculty/           # workloadUtils.js, FacultyCards.js, FacultyManagement.js
│               ├── schedule-generator/ # constants.js, scheduleHelpers.js, solverEngine.js, autoFixEngine.js, uiParts.js, ScheduleGenerator.js
│               ├── timetables/        # DepEdPrintParts.js, TimeTables.js
│               └── substitute-finder/ # pinchHitUtils.js, SubstituteFinder.js
├── ARCHITECTURE.md
└── README.md
```

---

## 2. Final Defense Feature-to-Code Quick Lookup Table

| Feature / Regulation | Exact File Path | Exact Function / Symbol |
|---|---|---|
| **Multi-Pass Solver (Passes 0–5)** | `frontend/src/features/dashboard/schedule-generator/solverEngine.js` | `generateSchedule` |
| **Hard Conflict Evaluator (14 Checks)** | `frontend/src/features/dashboard/schedule-generator/solverEngine.js` | `evaluateSchedule` |
| **Auto-Fix 60-Pass Repair Engine** | `frontend/src/features/dashboard/schedule-generator/autoFixEngine.js` | `getConflictResolutions` |
| **Blended Week & Break Slot Builder** | `frontend/src/features/dashboard/schedule-generator/scheduleHelpers.js` | `buildSlots`, `buildJhsPeriodTimingMap` |
| **SPA Multi-Teacher Breakout Matcher** | `frontend/src/features/dashboard/schedule-generator/scheduleHelpers.js` | `selectBreakoutTeachersForSlot`, `getTeacherStreamQualificationTier` |
| **Subject Exclusivity & SF7 Export** | `frontend/src/features/dashboard/SubjectDistributionChecklist.js` | `isSubjectRequiredForSection`, `computeSubjectDistributionMetrics` |
| **DepEd DO 012 Audited Minutes & Sync** | `frontend/src/utils/bellScheduleMath.js` | `auditSubjectsCatalogAgainstBell`, `syncSubjectsArrayToBell`, `computeBlendedWeeklyMinutes` |
| **DepEd DO 005 Day-Aware Teacher Load** | `frontend/src/features/dashboard/faculty/workloadUtils.js` | `calculateTeacherLoads` |
| **DepEd DO 005 Bell-Scaled Solver Caps** | `frontend/src/utils/bellScheduleMath.js` | `getDepEdMaxPeriodsForBell` |
| **Pinch-Hit 100-Point Scoring Rubric** | `frontend/src/features/dashboard/substitute-finder/SubstituteFinder.js` | Candidate ranking `useMemo` & `normalizeAndMigratePinchHitMap` (`pinchHitUtils.js`) |
| **40-Year Archive & Rollover Engine** | `frontend/src/utils/historicalSchoolYears.js` | `snapshotCurrentSchoolYear`, `archiveCurrentSchoolYearAndStartNew`, `loadFullHistoricalYear` |
| **XAMPP MySQL & LAN Sync Bridge** | `frontend/src/services/xamppSync.js` | `initXamppSync`, `pullAndReconcile`, `syncState` |
| **PHP MySQL API & Fallback Store** | `api/sync.php` | Auto-provisioning + `archives_list` / `archive_get` / `archive_upsert` / `all` |
| **DepEd Official Print Header & Signatories** | `frontend/src/features/dashboard/timetables/DepEdPrintParts.js` | `DepEdTopHeader`, `SignatoryBlock` |
| **Live Public Bell Clock & Pinch-Hit View** | `frontend/src/utils/publicLiveData.js` & `features/homepage/CurrentAssignmentView.js` | `computeLiveBellStatus`, `CurrentAssignmentView` |
| **Guided 6-Step Prerequisite Gating** | `frontend/src/features/dashboard/DashboardOverview.js` | `workflowSteps` |
| **Admin Authentication & Isolation** | `frontend/src/services/auth.js` | `verifyAdminCredentials`, `isAdminAuthenticated` |

---

## 3. Styling Standard

- **Zero React JSX `<style>` tags:** All print, keyframe, scrollbar, and responsive rules live cleanly inside `frontend/src/styles/`.
- **Design Tokens & Shared Primitives:** Colors, radii, shadows, inputs, buttons, modals, and badges come from `styles/tokens.css` and `styles/common.css`.
- **Dynamic Inline Styles Only:** `style={{ ... }}` inside JSX is reserved strictly for dynamic runtime calculations (progress bar widths, status colors, responsive sidebar offsets, or dynamic timetable grid templates).

---

## 4. Data Flow & XAMPP Sync

1. All operational state lives locally in `localStorage` under `turotugma_*` keys for instant UI updates.
2. `xamppSync.js` intercepts `setItem` / `removeItem`, debounces writes (`80ms`), pushes to `api/sync.php`, and polls `?action=meta` every `2.5s` across LAN browsers.
3. On the PHP side, `api/sync.php` persists to `turotugma_db` MySQL tables (`system_state`, `teachers`, `subjects`, `sections`, `published_schedules`, `historical_archives`), falling back seamlessly to `api/storage_fallback.json` and `api/archives_fallback/` when MySQL is stopped.
