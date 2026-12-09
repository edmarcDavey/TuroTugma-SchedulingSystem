# TuroTugma: Smart Scheduling System
## Complete User Manual, Administrator Guide & Operational Reference

> **System Scope:** Tailored for Philippine Junior High School (JHS, Grades 7–10) and Senior High School (SHS, Grades 11–12), pre-configured for **Diadi National High School (`300627`)**.  
> **Architecture:** React Single-Page Frontend (`frontend/`) + XAMPP Apache/PHP (`api/sync.php`, `api/export.php`) + MySQL (`turotugma_db`) with Automatic JSON File & Browser Offline Fallback.

---

## Table of Contents

1. [System Overview, Philosophy & Regulatory Alignment](#1-system-overview-philosophy--regulatory-alignment)
2. [System Setup, Routes & XAMPP Multi-Device LAN Sync](#2-system-setup-routes--xampp-multi-device-lan-sync)
3. [Authentication, Access Control & Admin Navigation](#3-authentication-access-control--admin-navigation)
4. [Module 1: Admin Dashboard Overview](#4-module-1-admin-dashboard-overview)
5. [Module 2: School Profile & Settings](#5-module-2-school-profile--settings)
6. [Module 3: Sections Management](#6-module-3-sections-management)
7. [Module 4: Subjects Management](#7-module-4-subjects-management)
8. [Module 5: Faculty Management](#8-module-5-faculty-management)
9. [Module 6: Schedule Generator & Subject Distribution Checklist](#9-module-6-schedule-generator--subject-distribution-checklist)
10. [Module 7: Official DepEd Timetables & Printing](#10-module-7-official-deped-timetables--printing)
11. [Module 8: Pinch-Hit Finder & Official Substitute Memoranda](#11-module-8-pinch-hit-finder--official-substitute-memoranda)
12. [Module 9: Public Homepage & Public / Teacher Portal](#12-module-9-public-homepage--public--teacher-portal)
13. [Quick Reference: Browser Storage Keys & Sync Matrix](#13-quick-reference-browser-storage-keys--sync-matrix)
14. [Mistake-Prevention & Error-Handling Reference](#14-mistake-prevention--error-handling-reference)
15. [Comprehensive Troubleshooting Guide & Operational Notes](#15-comprehensive-troubleshooting-guide--operational-notes)

---

## 1. System Overview, Philosophy & Regulatory Alignment

**TuroTugma** is an automated and manual timetable generation, DepEd teacher-workload governance, and daily substitute ("Pinch-Hit") management platform built for Philippine public secondary schools. It eliminates manual period clashes, enforces statutory teaching caps, adapts automatically to shifting department staffing ratios every semester, and prints DepEd-formatted schedules and substitution memoranda directly to A4 PDF.

### DepEd Orders & Statutory Standards Implemented

| Regulation | Where Enforced in TuroTugma | Exact Operational Rule |
|---|---|---|
| **DepEd DO 012** *(MATATAG Time Allotments)* | Scheduling Configurations, Subjects Management, Bell Math Engine (`bellScheduleMath.js`) | Audits blended Regular + Shortened weekly minutes against `225m` (Core), `200m` (Option B), `135m` (SP-STEM electives), and `45m` (HGP/Enrichment) targets. |
| **DepEd DO 017, s. 2026** *(Strengthened SHS)* | Sections, Subjects, Schedule Generator, Signatories | Supports 3-Term Trimester (`All 3 Terms`, `Term 1–3`) + Academic & TechPro Clusters (`160h`/`80h`/`320h`) and SDO-level ASDS/SDS signatory blocks. |
| **DepEd DO 005, s. 2024 & RA 4670** *(Teacher Workload)* | Faculty Management, Unified Workload Engine (`teacherWorkloadEngine.js`), Ratio-Adaptive Solver, Dashboard Analytics, Pinch-Hit | Enforces `30.0 hrs/wk` Full-Time (`6.0 hrs/day`) and `20.0 hrs/wk` Part-Time statutory caps, `15.0 hrs/wk` Balanced floor (`10.0h` PT), **+5.0h Class Adviser credit** (absorbing 1 HGP slot), **+4.0h Major Ancillary relief**, custom relief credits (`ancillaryCreditHours`, up to `20h`), and soft fatigue guards (`≤ 3` straight periods excl. lunch / `≤ 5` per day / `≤ 3` preps). |
| **DepEd DO 009, s. 2026** *(3-Term School Calendar)* | School Profile (`Academic Years`), Public Views | Displays Term 1–3 operational selector when SHS is enabled (`offeredLevels !== "jhs_only"`). |
| **DepEd DO 001, s. 2024 & OP MC No. 24, s. 2023** | School Profile & Official Printouts | Embeds Circular DepEd Seal, DepEd Corporate Torch Wordmark, and **Bagong Pilipinas** insignia. |

> **Important Scope Boundaries (Read Before First Defense):**  
> 1. **No Room Numbers or Student Headcounts:** Matching Diadi National High School operations, TuroTugma tracks **sections, naming themes, subjects, faculty profiles, ancillary duties, bell timings, timetables, historical archives, and daily pinch-hit substitutions**—not physical room assignments or individual learner enrollment lists.  
> 2. **Checklist CSV vs. DepEd LIS SF7 / SF7-SHS:** TuroTugma exports a section-by-section **Subject Distribution Checklist CSV** (`Export Checklist (CSV)`), intentionally renamed so it never over-claims an official DepEd SF7 / SF7-SHS form (official LIS SF7 requires HR Fund Source and non-teaching personnel records).

### End-to-End Operational Workflow Diagram

```
+-------------------------------------------------------------------------+
|               XAMPP Apache / MySQL LAN Sync (turotugma_db)              |
|     Real-time multi-browser & multi-device Wi-Fi state synchronization  |
+------------------------------------+------------------------------------+
                                     |
                                     v
  1. School Profile & Settings ---> (Identity, Seals, Signatories, Bell Config)
                                     |
        +----------------------------+----------------------------+
        v                            v                            v
  2. Sections                  3. Subjects                 4. Faculty
  (Grades, Themes,             (Locked to Bell Slot,       (DO 005 Caps, Majors,
   Programs/Tracks)             DO 012 Targets,             Ancillaries, Advisers,
                                Breakout Streams)           Unavailable Periods)
        +----------------------------+----------------------------+
                                     |
                                     v
             5. Schedule Generator (6-Stage Solver + Ratio-Adaptive Engine)
      [Pass 0: Adaptive Healthy/Surplus/Shortage Cohort + HGP Adviser Binding]
      -> [Pass 1: Fixed Locks] -> [Pass 2: Latin-Square + Max-3 Break Guard]
      -> [Pass 3: Compaction] -> [Pass 4: Continuity Swaps] -> [Pass 5: Last Slot]
                                     |
          +--------------------------+--------------------------+
          v                          v                          v
   Subject Checklist          Conflicts & Auto-Fix       Drafts (Max 10)
   (Checklist CSV +           (60-Pass Repair Engine     & Publish Action
    1-Click Swap)              + Quick Capacity Fix)            |
                                                                v
                                                    turotugma_published_schedules
                                                                |
          +--------------------------+--------------------------+
          v                          v                          v
  6. Time Tables             7. Public Portal           8. Pinch-Hit Finder
  (Official A4 Landscape     (Live Bell Clock, Free     (Non-Destructive Daily
   Print & PDF Export)        Teachers, Published Only)  Subs & A4 Formal Memo)
```

---

## 2. System Setup, Routes & XAMPP Multi-Device LAN Sync

### Application Routes (Public vs. Protected)

TuroTugma uses client-side History routing with automatic access enforcement:

| URL Path | Access | Module Loaded | Operational Notes |
|---|---|---|---|
| `/` *(or unknown path)* | **Public** | Public Landing Page | Hero live bento grid, features, 3-step guide, live preview search |
| `/public-dashboard` | **Public** | Public / Teacher Portal | `?tab=current-assignment` (default) or `?tab=final-timetables`; shows Admin switch-back controls **only** when signed in on the same browser tab |
| `/login` | **Public** | Admin Login Screen | Validates Employee ID & Password; redirects to `/dashboard` on success |
| `/dashboard` | **Admin Only** | Protected Admin Workspace | Supports `?tab=<module>` and `?subtab=<subtab>`; unauthenticated or expired sessions immediately redirect to `/login` |

### Starting the System Locally (Apache + MySQL + React)

1. Open **XAMPP Control Panel** and start **Apache** and **MySQL**. *(Do **not** run `php artisan serve`—TuroTugma uses native PHP APIs under `api/` without Laravel scaffolding.)*
2. Start the frontend in development mode (`cd frontend` then `npm start`) **or** serve the compiled production build (`npm run build --prefix frontend` / Apache vhost pointing to `frontend/build` alongside `/SchedulingSystem/api/`).
3. On first HTTP hit to `api/sync.php`, PHP connects to `127.0.0.1` (`root`, blank password, `2s` timeout) and auto-creates database **`turotugma_db`** with **6 InnoDB (`utf8mb4_unicode_ci`) tables**:
   1. `system_state` — Master JSON state key-value store driving real-time LAN sync (`state_key`, `state_value`, `updated_at`).
   2. `teachers` — Auto-mirrored relational roster from `turotugma_faculty`.
   3. `subjects` — Auto-mirrored catalog from `turotugma_subjects`.
   4. `sections` — Auto-mirrored section records from `turotugma_sections_created`.
   5. `published_schedules` — Auto-mirrored published master timetables (`schedule_key`, `academic_year`, `schedule_type`, `total_assignments`, `conflicts_count`, `published_at`, `payload_json`).
   6. `historical_archives` — Per-year full archive storage (`40+` school years supported).

### 3-Tier Sync Fallback Architecture

Every sidebar and login footer displays a real-time sync badge (`xavier` / `xamppSync.js` polling `http(s)://<hostname>/SchedulingSystem/api/sync.php`):

| Indicator | Engine Mode | Exact Behavior & Fallback Guarantee |
|---|---|---|
| **Green Dot** — `MySQL Live LAN Sync` | `mysql` | Apache + MySQL (`turotugma_db`) connected. Real-time LAN updates across all computers/phones on Wi-Fi; relational tables live-updated for phpMyAdmin inspection. |
| **Blue Dot** — `Apache File Sync` | `file_fallback` | Apache running, MySQL stopped/unreachable. PHP transparently reads/writes `api/storage_fallback.json` and `api/archives_fallback/<yearId>.json` so LAN sharing still works without losing data. |
| **Amber Dot** — `Local Browser Only` | `offline` | Apache stopped/offline. Frontend safely reads/writes `localStorage` on the local workstation with zero UI crashes until XAMPP is started. |

### Sync Mechanics & Important Caveats

- **Boot Reconciliation:** On app load, `initXamppSync()` waits up to **1.8 seconds** to pull remote state before rendering. If the server is brand-new/empty and the browser holds existing data, it seeds the server automatically.
- **Debounced Writes & 2.5s Polling:** Any modification to a `turotugma_*` key pushes after **80ms** (`POST action=upsert`). Open clients poll `GET ?action=meta` every **2.5 seconds** (plus on window `focus`); if server `version` increased, they fetch `GET ?action=all` and soft-refresh affected views.
- **Port Behavior Note (`xamppSync.js`):** Endpoint URL uses `window.location.hostname` (targeting Apache on default port `80` / `443`). Running XAMPP Apache on port `80` ensures `npm start` on port `3000` and production builds share the same PHP/MySQL backend seamlessly.

> **Important Sync Tips:**  
> 1. **Root Password:** If you add a XAMPP MySQL `root` password, update `api/sync.php` too—otherwise PHP safely drops into `file_fallback` mode.  
> 2. **File Fallback Non-Merge:** Edits saved to `api/storage_fallback.json` while MySQL is stopped do **not** auto-merge back into an already-populated MySQL database when MySQL restarts.  
> 3. **Fresh Pull Shortcut:** After pulling code updates, press **`Ctrl + Shift + R`** in the browser.

---

## 3. Authentication, Access Control & Admin Navigation

### Administrator Login & Tab-Scoped Session Security (`auth.js`)

| Field / Control | Value / Rule | Behavior |
|---|---|---|
| **Employee ID** | `EMP001` *(or `admin`, case-insensitive)* | Blank submit shows `"Please enter both your Employee ID and Password."` |
| **Password** | `admin123` *(trimmed, case-sensitive)* | Includes **`Show`** / **`Hide`** toggle; invalid input shows `"Invalid Employee ID or Password. Access denied."` |
| **Storage Mechanism** | **`sessionStorage` ONLY** (`turotugma_admin_session`) | **Closed Loop Prevention:** Any legacy `localStorage` session token is actively purged on check. Closing the tab or opening a new browser tab automatically requires a fresh login. |
| **Session Expiry** | **30 mins Idle** / **8 hrs Max** | Active clicks/keystrokes in `/dashboard` renew `lastActivityAt` every `30s`. Idle tabs (or kiosk monitors left on `/public-dashboard`) automatically expire after 30 minutes without activity. |

@@FIG4@@

> **Tip — Seamless Switching Without Shared-PC Exposure:**  
> When actively signed in as Admin in a browser tab, you can jump freely between `/dashboard` and `/public-dashboard` (via **`← Return to Admin Panel`** in the sidebar). As soon as you click **`Log Out`** (or **`Log Out (Admin)`** directly inside the Public Portal sidebar), close the tab, or leave it idle for `30` minutes, the session ends cleanly and `/dashboard` redirects back to `/login`.

### Admin Dashboard Sidebar (`DashboardShell.js`)

Desktop sidebar (`280px` expanded, `72px` collapsed) automatically adapts into a sticky mobile top header + slide-out drawer below `860px` width (or compact landscape `≤ 500px` height & `≤ 1024px` width):

| # | Sidebar Label | Query Route (`?tab=`) | Module Purpose |
|---|---|---|---|
| 1 | **Dashboard** | *(default)* | KPI metrics, 6-step gated workflow pipeline, DO 005 & completion charts |
| 2 | **School Profile & Settings** | `school-profile` | School identity, DepEd seals/signatories, bell schedules, S.Y. archives |
| 3 | **Sections** | `sections` | Grade section counts (`0–20`), naming schemes, JHS programs / SHS clusters |
| 4 | **Subjects** | `subjects` | Curriculum catalog, bell-locked durations, DO 012 targets, breakout streams |
| 5 | **Faculty** | `faculty` | Teacher profiles, DO 005 contact loads, advisers, ancillaries, CSV/XLSX import |
| 6 | **Schedule Generator** | `schedule-generator` | Ratio-Adaptive 6-stage solver, manual grid edit, auto-fix, checklist, publish |
| 7 | **Time Tables** | `time-tables` | Official DepEd A4 Landscape section & teacher schedules, Print & PDF export |
| 8 | **Pinch-Hit Finder** | `substitute-finder` | Daily substitute matching (100-pt rubric), history log & A4 formal memos |

---

## 4. Module 1: Admin Dashboard Overview

**Path:** Sidebar → **Dashboard** (`/dashboard`)

Every KPI card, Chart.js graph, pipeline badge, and conflict item dynamically scopes to **School Profile → `Curricular Levels Offered`** (`both`, `jhs_only`, or `shs_only`). Header buttons let you collapse **`Scheduling Pipeline (X/6 Ready)`** or jump to **`Public / Teacher Timetable Portal ↗`**.

@@FIG5@@

### Guided 6-Step School Year Scheduling Workflow & Prerequisite Gating

| Step | Stage Name | `READY` Condition | Gating Rule | Possible Badges |
|---|---|---|---|---|
| **1** | `School & Bell Config` | Always ready (defaults seeded) | Never locked | `READY` |
| **2** | `Sections & Themes` | `sectionsCount > 0` | Never locked | `READY` / `NEXT` / `PENDING` |
| **3** | `Curriculum Subjects` | `subjectsCount > 0` | Never locked | `READY` / `NEXT` / `PENDING` |
| **4** | `Faculty Roster` | `teachersCount > 0` | Never locked | `READY` / `NEXT` / `PENDING` |
| **5** | `Generate Schedule` | Prereqs met + schedule exists + `0` conflicts | **LOCKED** until Sections, Subjects & Faculty all `> 0` | `READY` / `LOCKED` / `NEXT` / `PENDING` |
| **6** | `Publish Timetables` | Prereqs met + schedule published | **LOCKED** until Prereqs met & schedule generated | `READY` / `LOCKED` / `NEXT` / `PENDING` |

Clicking any **LOCKED** stage redirects directly to the first incomplete prerequisite step (`NEXT`).

### 4 KPI Cards & Analytics Visualizations
1. **Active Teachers:** Counts active faculty (`active !== false`) and shows `Assigned • Unassigned` + JHS/SHS/Both split.
2. **Total Sections & Subjects Cards:** Show configured counts and per-grade / program mini-bars.
3. **Conflicts Detected:** Groups issues into **`Overlaps`** (double-bookings/multi-streams), **`Quotas`** (unmet/excess periods), and **`Rules`** (restrictions/expertise/locks).
4. **Teacher Load Distribution Doughnut (`DO 005`):** Evaluates the latest schedule per level (`draft` or `published`) using `15–30h` Balanced (`10–20h` PT) bands + **+5.0h Class Adviser credit** (absorbing 1 HGP slot).
5. **Schedule Completion Bar Chart & Department Stacked Breakdown:** Visualizes completion % per grade (capped at `99%` until `assigned >= required` → `100%`) plus 8 DepEd department load allocations, alongside the paginated **Unresolved Conflicts Card** (`3/page`, links to `#conflicts-card`).

---

## 5. Module 2: School Profile & Settings

**Path:** Sidebar → **School Profile & Settings** (`?tab=school-profile&subtab=...`)  
**Live Save Indicator:** **`Auto-saved (HH:MM:SS)`** (green), **`Saving...`** (`850ms` debounce on profile fields; immediate on bell configs), or **`Validation Error — Fix highlighted input`** (red, pauses persistence until invalid inputs are corrected).

### Sub-Tab 1: `DNHS Profile & Signatories` (`?subtab=profile`)

@@FIG6@@

- **Institutional Identity Protection:** Name, 6-digit DepEd School ID (`^\d{6}$`), Region, SDO, District, and Campus Address start locked behind **`Unlock Identity Fields`** to prevent accidental tampering. **`Curricular Levels Offered`** (`both`, `jhs_only`, `shs_only`) stays editable and scopes the whole system.
- **Live DepEd Letterhead Preview (`Collapse Live Preview`):**
  - Renders official **JHS** (includes Region line + **UPPERCASE** school name, District PSDS signatories) vs. **SHS** (omits Region line + Title Case school name, SDO CID/ASDS/SDS signatories per DO 017).
  - **4 Footer Seal Presets:** `Tri-Logo Footer`, `DepEd Wordmark + School Crest`, `School Crest Only`, and `Text-Only`. Supports custom seal uploads (auto-compressed, max **5 MB**, reverts safely on `QuotaExceededError`) and **`Copy JHS/SHS Seals to Both JHS & SHS`**.
- **Signatories & Contact Card:** Add `1–6` Subject Coordinators (`+ Add Coordinator`), toggle optional **`Conformed`** (JHS) / **`Reviewed`** (SHS) lines, validate institutional email & portal URL, and commit via **`Confirm & Sync DNHS Settings`**.

### Sub-Tab 2: `Scheduling Configurations` (`?subtab=scheduling`)

Configure **JHS** and **SHS** bell grids independently with real-time visual timeline feedback:

@@FIG7@@

1. **Operating Hours & Safeguard Reset:** Set `Daily Start Time` (`07:30` / `08:00`) and `Daily End Time` (`17:00`). Setting Start ≥ End immediately displays **`Reset to 07:30 AM – 05:00 PM`**.
2. **Days of Operations & Dual Sessions:** Toggle the active session brush (**`Regular Session`** vs. **`Shortened Session`**) and click weekday pills (`Mon`–`Sun`; default **Mon–Thu Regular**, **Fri Shortened**, **Sat–Sun Off**; minimum `1` active day).
3. **Numeric Bounds & Chronological Breaks:**
   - **Period Duration:** `20`–`120` mins (clamped on blur). Presets: **`60m (DNHS)`**, **`55m (Opt. B)`**, **`50m (Opt. B)`**, **`45m (Opt. A)`**.
   - **Periods Per Day:** `1`–`10` (clamped on blur; automatically trims or adjusts out-of-range breaks).
   - **Breaks (`5–90m`):** Drag-and-drop or click **`▲` / `▼`** arrows; enforces `Morning Recess < Lunch Break < Afternoon Break`. **`▸ Period Calculator`** recommends period counts matching section demand and school hours.
4. **Whole-Week Bell Capacity & Track Overflow Audit:**
   $$\text{Weekly Bell Capacity} = (\text{Regular Days} \times P_{\text{reg}}) + (\text{Shortened Days} \times P_{\text{short}})$$
   - Example: `4 Reg × 8p (60m) + 1 Short × 6p (45m)` = **`38 slots/wk`**.
   - If **Grade 7 SP-STEM** requires **`39 slots/wk`** (`29` Universal + `10` SP-STEM electives), TuroTugma displays **`Slot Capacity Warning: Track demand exceeds your 38-slot week for Grade 7 SP-STEM (39/38)`**—warning that 1 class/section cannot physically fit unless you increase Shortened Friday periods to `7` (`39` slots) or `8` (`40` slots), increase Regular periods, or trim 1 elective meeting.
5. **Bidirectional One-Click DepEd DO 012 Sync:** **`One-Click Sync All to Bell`**, **`Sync Meetings Up (Fix Shortfalls)`**, and **`Optimize Meetings Down (e.g. 5× → 4×)`** adjust subject `classesPerWeek` and `dailyMinutes` across the entire catalog in one click.

### Sub-Tab 3: `Academic Years & Historical Archives` (`?subtab=academic_years`)

@@FIG8@@

Designed for **40+ school years**: full payloads save in MySQL (`historical_archives`), while `localStorage` auto-compacts above `1.5 MB` to lightweight summary cards.
- **Active School Year Controls:** Inline **`Correct S.Y. label`** (validates consecutive `YYYY-YYYY`, `1950–2200`), DO 009 **Term 1–3** selector, **`Inspect Active Data`** (6 filter tabs + 3 A4 print modes), **`Save Checkpoint`** (non-destructive snapshot), and **`Start Next S.Y. / Rollover →`** (`Carry Over Setup`, `Selective Carry-Over`, or `CLEAN RESET` retaining Bell Configs).
- **Previous School Years Registry:** Includes 3 seeded DNHS reference years (`2025–2026`, `2024–2025`, `2023–2024`), search, type filter, **`Cards`** (`6/pg`) vs. **`Table`** (`10/pg`), `Inspect`, `Selective Reuse` (7 checkboxes), single-year `.json` export, and 2-step `Delete`.
- **Backup & Recovery Hub + Activity History:** Full System Backup (`turotugma_backup_v2` JSON covering all 16 datasets), auto-detecting JSON restore/import, and collapsible **`Activity History`** log (latest 10 of 35 audit entries).

---

## 6. Module 3: Sections Management

**Path:** Sidebar → **Sections** (`?tab=sections`)

@@FIG9@@

- **Overview vs. Edit Mode:** Displays grouped grade cards with color-coded program/track badges; click **`Edit Sections`** to adjust counts (`0–20` max per grade — typing `> 20` immediately clamps to `20` and shows `Max limit (20)`). Cannot save with `0` total sections.
- **`Naming Schemes` Modal:** 12 built-in vocabularies (`Gems`, `Trees`, `Flowers`, `Values`, `Philippine Heroes`, `Scientists`, `Constellations`, `Planets`, `Mountains`, `Rivers`, `Birds`, `Colors`) generating `Grade [N] - [Word]`. Create custom schemes, edit comma/newline word lists with live preview, or **`↺ Restore Default Presets`**.
- **Auto-Allocation Rules:**
  - **JHS:** `1` → Regular; `2` → SPA, Regular; `3` → SPA, SPJ, Regular; `4+` → SPA (#1), SPJ (#2), SP-STEM (#3), remainder Regular.
  - **SHS (DO 017):** Assigns **Tracks** (`Academic`, `TechPro`) across **9 Clusters** (`STEM`, `ABM`, `HUMSS`, `ICT`, `Industrial Arts & Maritime`, `Agriculture & Fishery Arts`, `Family & Consumer Science`, `Sports, Health & Wellness`, `General Academic / Electives`).

> **Note — Where Class Advisers Are Assigned:**  
> Sections Management defines room/section rosters and tracks only. Class Advisers (`HGP`) are assigned inside **Faculty Management** or automatically/manually inside **Schedule Generator → Subject Checklist**.

---

## 7. Module 4: Subjects Management

**Path:** Sidebar → **Subjects** (`?tab=subjects`)

@@FIG10@@

### Key Form Controls, Bell Locking & Conflict Guards
- **`Slot Length (Synced to Bell Config)` — Intentionally Locked:** Read-only field displaying your active Regular/Shortened bell duration (`×2` if Double Period Block). Prevents users from inventing incompatible subject durations like 40m inside a 60m period grid.
- **Teaching Modes:** `Single Teacher (Default)` vs. `Multi-Teacher Breakout` (`2–6` simultaneous streams such as SPA specializations, each supporting `Auto-Match by Major` or `Lock Specific Teacher`).
- **Validation Guards (Prevent Bad Rules):**
  - Blank `Subject Name` or `Subject Code` blocked on submit.
  - `Double Period Block` requires `Classes per Week >= 2` and cannot use `Last Available Period`.
  - Locking `Preferred Day` to a specific weekday (`Monday`–`Friday`) restricts `Classes per Week` to `1` (`2` if Double Period).
  - Uniqueness key blocks duplicate `Code | Level | Grade | Term | Scope | Strand` entries.
- **Bell Sync Banner & Excel/CSV Import:** One-click **`Sync Shortfalls Up` / `Optimize Meetings Down`** banners; bulk `.xlsx`/`.xls`/`.csv` import (`Download CSV Template`) auto-syncs `dailyMinutes` to the active bell schedule and flags duplicate rows before importing.

### DepEd DO 012 / DO 017 Weekly Minute Targets Reference

| Curriculum Category | Subjects | Target / Week | Standard Pattern |
|---|---|---|---|
| **JHS Priority Core** | `ENG`, `MATH`, `SCI`, `VE` / `ESP` / `GMRC` | **225 mins/wk** | `4×/wk` @ `60m` (or `5×/wk` @ `45–55m`) |
| **JHS Other Learning Areas** | `FIL`, `AP`, `MAPEH`, `TLE`, `SPASPEC`, `ICT-SPJ` | **200m/wk** (Opt. B `≥50m`) / **225m/wk** (Opt. A `<50m`) | `4×/wk` @ `60m` / `5×/wk` @ `45m` |
| **JHS SP-STEM Electives** | `ELEMALG`, `ENVSCI`, `ICT-STEM`, SP-STEM | **135 mins/wk** | `3×/wk` @ `45–60m` |
| **Guidance / Enrichment** | `HGP`, `ARAL`, `DEVREAD`, `Enrichment` | **45 mins/wk** | `1×/wk` |
| **SHS Standard / PEH** | SHS Core/Elective / `PEH*` | **200m/wk** / **90m/wk** (`PEH`) | `4×/wk` / `2×/wk` |

---

## 8. Module 5: Faculty Management

**Path:** Sidebar → **Faculty** (`?tab=faculty`)

@@FIG11@@

### Directory, KPI Filters & Export Roster
- **5 Clickable KPI Cards:** **`Total Faculty`**, **`Balanced (Target Load)`**, **`Underload`**, **`Overload`**, **`Unassigned`** — clicking any card filters the roster instantly; toggle **`Grid View`** vs. **`List View`** or multi-select **`Position`**, **`Subjects`**, and **`Grade Level`** filter chips.
- **Add/Edit Drawer Validations:** Enforces unique uppercase `Employee ID`, valid unique lowercase `Email`, Philippine mobile format (`09XXXXXXXXX` or `+639XXXXXXXXX`), `≥ 1` Subject Expertise, and `≥ 1` Grade Assignment. Quick chips add DepEd ancillaries (`+ DRRM Coordinator`, `+ ICT Coordinator`, etc.).
- **Unavailable Periods Sync:** `P1–P12` chips (populated dynamically from generated schedule period options) sync live with Schedule Generator → **Restrictions**.
- **Export Roster (`22` Columns):** Exports filtered faculty to **`.xlsx`** or **`.csv`** via `/SchedulingSystem/api/export.php` (auto-falling back to browser Blob download if offline).

### DepEd DO 005, s. 2024 & RA 4670 Workload Formulas (`teacherWorkloadEngine.js`)

All dashboards, faculty cards, solver caps, and conflict checks read from the single unified engine **`teacherWorkloadEngine.js`**:

1. **Active Load Source:** Evaluates the latest schedule per level (`turotugma_published_schedules` vs. `turotugma_schedule_drafts`) using true day-aware minutes (`60m` Mon–Thu + `45m` Fri) across primary, co-teacher, and multi-teacher breakout assignments (including combined JHS + SHS totals when `offeredLevels === "both"`):
   $$\text{Classroom Contact Hours} = \text{round}\left(\frac{\text{Total Active Minutes}}{60} \times 10\right) / 10$$
2. **Adviser, Major Ancillary & Custom Relief Credits:**
   - **Class Adviser:** Assigned HGP/Homeroom adviser absorbs 1 weekly HGP slot (`0` duplicate contact minutes added) and earns **`+5.0 hrs/wk`** relief credit once teaching at least one class/HGP.
   - **Major Ancillary Roles:** Coordinators/Heads (`DRRM`, `ICT`, `LIS/EBEIS`, `Grade Level Chair`, `Canteen`, `SBM`, `Guidance Coordinator`, `Property Custodian`, `Prefect of Discipline`, `Dept. Head`) earn **`+4.0 hrs/wk`** relief credit.
   - **Custom Relief Credits:** Explicit `ancillaryCreditHours` uses `Math.max(explicitCredit, roleCredit)` (clamped up to `20.0h`). Unassigned teachers (`0` periods and no HGP) remain `0h Unassigned`.
   $$\text{Total Credited Weekly Hours} = \text{Classroom Contact Hours} + \text{Role Relief Credit}$$
3. **Bell-Scaled Weekly Caps & Classification Bands:**
   - **Full-Time:** `Unassigned = 0h`, `Underload < 15.0h`, `Balanced 15.0–30.0h`, `Overload > 30.0h` (default `24` classroom periods on 60m bells, scaling upward automatically for 45m/50m bells and lowering by credit hours so classroom + relief never exceeds `30.0h`).
   - **Part-Time:** `< 10.0h` Underload, `10.0–20.0h` Balanced, `> 20.0h` Overload.
   - **Unavailable Slots:** Blocked/restricted slots subtract from a teacher's feasible weekly capacity before Pass 0 allocation.

---

## 9. Module 6: Schedule Generator & Subject Distribution Checklist

**Path:** Sidebar → **Schedule Generator** (`?tab=schedule-generator`)

@@FIG12@@

### Unified Ratio-Adaptive DO 005 Policy (3-Regime Solver Engine)

Instead of making administrators guess a school-wide policy dropdown every semester, **`Pass 0`** in `solverEngine.js` partitions each discipline by **exact primary subject cohort** (`tier >= 3` first, falling back to `>= 2`) so specialized programs (`SPASPEC`, `ELEMALG`) never mask staffing gaps in core subjects, and automatically picks the optimal DepEd strategy per cohort:

| Staffing Regime | Condition (`Avg Hours/Teacher`) | Automatic Solver Allocation Strategy |
|---|---|---|
| **1. Healthy Ratio** | `15.0h ≤ avgHours ≤ avgCapHours` | **Equal Fair Distribution:** Deploys all qualified teachers in the cohort evenly by utilization ratio, keeping balanced loads with **`0` Unassigned teachers**. |
| **2. Teacher Surplus** *(Many teachers, few classes)* | `avgHours < 15.0h` *(below DO 005 floor)* | **Floor-First Consolidation (`16.0h` floor):** Prioritizes Permanent & classroom faculty first up to the Balanced floor so staff don't all collapse into Underload, isolating true excess as Reserve (`0h` / eligible for spillover). |
| **3. Teacher Shortage** *(Many classes, few teachers)* | `avgHours > avgCapHours` *(above cap)* | **Cap-Protected + Secondary Spillover:** Runs last (after Healthy/Surplus). Fills primary specialists safely up to `maxTeachingLoadCap`, then spills excess sections onto faculty holding **Secondary Expertise** (`tier >= 1`) with spare capacity before falling back transparently. |

- **Under-Floor Adviser Boost & Domain-Peer Rescue:** Pass 0 Step 3b identifies underload elective specialists (e.g., `DEVREAD`) and shares eligible parent-department periods cleanly, while Step 4 assigns section Class Advisers (`HGP`/`ARAL`) from teachers already teaching that section—lifting the 64-teacher DNHS dataset to **`64 Balanced / 0 Underload / 0 Overload / 0 Unassigned`** (`19.3h` average) with `0` conflicts.

### 7-Stage Timetable Pipeline (Passes 0–6) & Fatigue Guards
1. **Pass 0:** Ratio-Adaptive Cohort Pre-Allocation (bounded by cohort fair-share target and `≤ 3` distinct grade-subject preparations), Step 3b Domain-Peer Rescue, and Class Adviser binding.
2. **MRV Ordering & Pass 1:** Schedules constrained tracks first (`SP-STEM` → `SPA` → `SPJ` → `Regular`) and locks fixed periods (`Mon P1 HGP`).
3. **Pass 2 + Break Guard + Breakouts + Recovery:** Latin-square distribution enforcing the soft continuous-teaching guard (**`≤ 3` consecutive periods without a vacant period**, **`≤ 5` teaching periods/day**), simultaneous Multi-Teacher SPA breakouts, and Pass 2B/unmet-quota fallback recovery so classes are never dropped.
4. **Pass 3, 4 & 5.5 (Quality & Continuity Repair):** Iterative **`compactSectionHoles`** passes eliminate mid-day student idle gaps, **`unifySplitSectionTeachers`** guarantees 1 dedicated teacher per subject per section (`0.0%` split teachers), and 6-pass + 3-way cyclic horizontal alignment keeps daily classes at uniform bell periods (`83.3%` horizontal continuity), while protecting `Last Available Period` (`ARAL`) placement rules.
5. **Pass 6 (Whole-Bundle Load-Evening Sweep):** Rebalances whole section-subject bundles from heavy/overloaded teachers to under-cap peers while preserving Surplus floor consolidation and single-teacher section continuity.

| Protection Layer | Enforced Teaching Faculty Safeguards | Behavior |
|---|---|---|
| **Hard Rules** *(Blocked / Flagged as Conflict)* | Full-Time `> 30.0h` / Part-Time `> 20.0h` RA 4670 Overload; Same-Level, Cross-Level (JHS↔SHS) & Breakout Double-Booking; Restricted/Unavailable Periods; Expertise & Grade-Level Fit | Strictly blocked in solver; manual edits exceeding `30h`/`20h` raise explicit **`Workload Overload (RA 4670)`** conflict + dropdown **`Near Limit`** / **`OVERLOAD`** load badges. |
| **Soft Guards** *(Preferred First, Safe Fallback)* | `≤ 3` straight back-to-back periods (`wouldExceedContinuousTeachingLimit`), `≤ 5` classes in one day, `≤ 3` distinct preparations, whole-section single-teacher continuity | Enforced in normal Pass 2A & Pass 0; gracefully relaxes in Pass 2B recovery / paired blocks only when strictly required to keep a class scheduled. |

- **Load-Aware Live Editing & Auto-Fix:** Grid teacher selectors show live `Xh/Yh` load badges, and **`autoFixEngine.js`** ranks under-cap, lowest-utilization qualified substitute teachers first.

### Inspector Drawers (`Drafts`, `Conflicts`, `Restrictions`, `Subject Checklist`)

@@FIG13@@

- **`Subject Checklist` Drawer:** Displays real-time section-by-section coverage (`SP-STEM`, `SPA`, `SPJ`, `Regular`, `Universal HGP`). Clicking **`Export Checklist (CSV)`** downloads a 12-column flat audit sheet (`DNHS_Subject_Distribution_Checklist_<SCOPE>.csv`). Clicking an unassigned/under-covered row lets you assign or perform an **atomic 1-click Smart Clash Swap**.
- **`Conflicts` Drawer (`60`-Pass Auto-Fix):** Diagnoses timetable capacity shortfalls (offering **`Expand to 9 Periods & Populate`**) and runs 14 iterative repair strategies or per-conflict **`Apply Fix`**.
- **`Restrictions` Drawer (`Faculty Restrictions` & `Subject Constraints`):** Restrict individual faculty or entire ancillary groups (`DRRM Coordinator`, etc.), syncing via **`persistFacultyUnavailablePeriods`**. *(Note: Because effective restrictions merge the union of `config.constraints.teacherRestrictions` and `teacher.unavailablePeriods`, removing a restriction inside the Schedule Generator **Restrictions** tab clears **both** copies at once.)*

### Save Draft vs. Publish Lifecycle & Storage Protection

@@FIG14@@

| Action | Where Stored (Local + MySQL) | Behavior in UI & Protection |
|---|---|---|
| **`Generate` / `Save Draft`** | `turotugma_schedule_drafts` *(max 10 newest drafts)* + `system_state` | Saved internally for Admins only; **never shown on Public Portal**. |
| **`Publish`** | `turotugma_published_schedules[scope]` + **`published_schedules`** SQL table **AND** archived inside `turotugma_schedule_drafts` | Immediately goes live on **Time Tables**, **Public Final Time Tables**, and **Pinch-Hit Finder**. Appears inside **Drafts** with a green **`Published`** badge and its **Delete** button disabled until superseded by a newer publication (which automatically demotes the old one back to `Draft`). |

---

## 10. Module 7: Official DepEd Timetables & Printing

**Path:** Sidebar → **Time Tables** (`?tab=time-tables`)

@@FIG15@@

- **`Schedule Source:` Selector:** Switch cleanly between **`Published Active`** schedules and **`Saved Draft`** previews (`DRAFT - FOR APPROVAL` watermark automatically stamps drafts so internal prints are never mistaken for final releases).
- **3-Tab Viewing Switcher:**
  1. **`Classroom Programs (Sections)`** — DepEd section sheets with 4-tier adviser auto-resolution.
  2. **`Teacher Schedules`** — Individual teacher weekly timetables (includes **`Find Pinch-Hit for {Teacher} →`** direct handoff).
  3. **`Teacher Vacant Time`** — All-faculty weekly vacant/prep summary, common LAC/meeting slot matrix, and 3-hr block limit audit.
- **A4 Landscape Print & PDF Export:**
  - Dual-Time sticky columns (`M, T, W, Th` vs. `F`), gold DepEd banners (`FLAG RAISING CEREMONY`, `RECESS`, `LUNCH BREAK`, `ROOM MAINTENANCE`), JHS/SHS masthead & signatory rosters.
  - **`Export as PDF`** normalizes each section/teacher sheet to **1 exact A4 Landscape page** via `html2pdf.js`, while **`Teacher Vacant Time`** automatically paginates cleanly across multi-page A4 landscape sheets without row clipping. *Tip:* In browser **`Print Schedule`**, enable **Background graphics**.

### Teacher Vacant Time Summary Tab (`TeacherVacantTimeTab.js`)

@@FIG19@@

- **4 Summary KPI Cards:** **`Teachers Shown`**, **`Avg Open Vacant / Week`**, **`Within 3-Hr Block Limit`** (measures teachers whose longest back-to-back teaching run—properly **splitting across Lunch Break** after `P4` so morning `P3–P4` + afternoon `P5–P7` never falsely counts as 5 straight hours—stays `≤ 3` periods), and **`Best Common Free Slots`** (one-click chips showing 100% or highest free slots, with a tip to filter by Department to locate mid-day LAC/meeting periods).
- **Clickable Common Vacant-Slot Finder Matrix (Day × Period):** Displays `X / Y free` counts per active school slot (omitted shortened-day slots like 7-period Friday `P8` cleanly show **`N/A`** and are excluded from vacant totals). Clicking any cell toggles the **Vacant Day + Period** filter for the table below.
- **Summary Table, Legend & Exports:** Shows each teacher's Department, `Adviser` chip, compact Mon–Fri vacant ranges (e.g., `P3–P6, P8` with hover bell-time tooltips), dashed amber **`P#*`** tags for slots marked unavailable in Faculty Profiles, **Teaching (Periods)**, **Vacant (Periods)**, and **Max Back-to-Back (Excl. Lunch)**. Clicking any teacher's name jumps straight to **`Teacher Schedules`** for that teacher; **`Export Vacant CSV`** downloads an RFC-4180 Excel-safe report.

---

## 11. Module 8: Pinch-Hit Finder & Official Substitute Memoranda

**Path:** Sidebar → **Pinch-Hit Finder** (`?tab=substitute-finder`)

> **Non-Destructive Date-Keyed Guarantee:** Master published schedules (`turotugma_published_schedules`) are **never mutated**. Substitutes and absences store separately per `YYYY-MM-DD` date (`15`-day span max, auto-skipping weekends/off days).

@@FIG16@@

### Assigning & Scoring Candidates (100-Point Rubric)
1. **Absence Context:** Select 1 or multiple active absent teachers via **`Select Absent Teacher(s)...`**, date range, period window (`1st`–`Last`), and DepEd reason. **Cascade Conflict Banner** warns if an absent teacher was previously scheduled to cover someone else (`Unassign & Cover Now`).
2. **Exact 100-Point Scoring Formula (`pinchHitUtils.js`):**
   - **Free This Period (`40 pts`):** Free of regular class, `unavailablePeriods`, other pinch-hits, and recorded absence *(busy toggle caps score at 40%)*.
   - **Subject Match (`30 pts`):** `30` exact match/SPA stream; `18` related (`MAPEH` ↔ `SPA`); `0` otherwise.
   - **Grade Level Match (`15 pts`):** `15` if assigned to that grade; `0` otherwise.
   - **Workload Headroom (`10 pts`):** `round(((6 - effectiveDayLoad) / 6) × 10)` clamped `0–10`.
   - **30-Day Rotation Fairness (`5 pts`):** `5` (`0` prior), `3` (`1–2`), `1` (`3–4`), `0` (`5+`).
3. **`Details` Drawer & `Auto-Assign Best Matches`:** Expand **`Details`** to inspect `Yes:`/`Note:` rationale + full **`P1–P8`** daily color timeline (**Free** / **Busy** / **P-Hit**). **`Auto-Assign Best Matches`** fills remaining uncovered classes with batch fairness penalties (`-sameDay × 4 - range × 2`), then **`Save & Finalize ({N})`** commits to `Upcoming Schedules` and `Pinch-Hit History & Log` (`Export CSV`, 13 columns).

### Formal DepEd Memorandum Modal (`View Formal Letter`)

@@FIG17@@

- **3 Letter Formats:** `Consolidated (All-in-One)`, `Per Substitute Teacher (Individual)` *(1 A4 page per sub)*, and `Per Absent Teacher`.
- Includes editable `Memo No.` (`SO-YYYY-MM-DD`), `Prepared By`, `Approved By`, signature-ready **`Conforme (Signature)`** column, **`Print A4`** (`Ctrl+P`), and **`Download A4 PDF`**.

---

## 12. Module 9: Public Homepage & Public / Teacher Portal

### Public Landing Page (`/`)

@@FIG1@@

Displays live school identity, current bell period status, featured section card, conflict badge, 2×2 system counters, and live searchable assignment preview without authentication.

### Public / Teacher Portal (`/public-dashboard`)

@@FIG2@@

- **Tab 1 — `Current Assignment View` (`?tab=current-assignment`):** Real-time bell clock (`Period · Live`, `Break`, `After School`, `Weekend`), `Day`/`Period`/`Grade` filters, `Teacher`/`Subject`/`Section` sort chips, **`Back to Live`** reset, live green **`Sub for <Teacher>`** / red **`Absent • Needs Sub`** badges *(today's date only)*, and the **Available Teachers (Free This Period)** list.
- **Tab 2 — `Final Time Tables` (`?tab=final-timetables`):** Strictly reads **`turotugma_published_schedules`** (`DRAFT - FOR APPROVAL` never leaks onto public screens). Switch between `Timetables of Sections` and `Timetables of Teachers` with `Print Schedule` and `Export as PDF`.

@@FIG3@@

- **Admin Switch-Back Bar (Tab-Scoped Only):** When you open `/public-dashboard` in the **same tab** where you are logged in as Admin, the sidebar shows **`← Return to Admin Panel`** and **`Log Out (Admin)`** (allowing kiosk lock without returning to Admin). In any new tab or logged-out session, those controls are completely hidden.

@@FIG18@@

---

## 13. Quick Reference: Browser Storage Keys & Sync Matrix

| Storage Key | Storage Location | Purpose | Clean Reset |
|---|---|---|---|
| `turotugma_school_profile` | `localStorage` + MySQL | Identity, seals, signatories, S.Y., Term 1–3 | **Kept** |
| `turotugma_schedule_configurations` | `localStorage` + MySQL | Regular/Shortened timings, breaks, constraints | **Kept** |
| `turotugma_sections_created` | `localStorage` + MySQL + `sections` SQL | JHS & SHS grade sections & classifications | Cleared (`{}`) |
| `turotugma_naming_schemes` | `localStorage` + MySQL | Section naming schemes | Cleared |
| `turotugma_section_advisers` | `localStorage` + MySQL | Class Adviser bindings | Cleared (`{}`) |
| `turotugma_subjects` | `localStorage` + MySQL + `subjects` SQL | Subject catalog, DO 012 targets, breakout streams | Cleared (`[]`) |
| `turotugma_faculty` | `localStorage` + MySQL + `teachers` SQL | Faculty profiles, DO 005 metadata, unavailable slots | Cleared (`[]`) |
| `turotugma_schedule_unavailable_periods` | `localStorage` + MySQL | Dynamic period options (`P1–P8`) & sync state | Cleared |
| `turotugma_schedule_drafts` | `localStorage` + MySQL | Up to 10 most recent drafts + published record | Cleared (`[]`) |
| `turotugma_published_schedules` | `localStorage` + MySQL + `published_schedules` SQL | Official published JHS/SHS master schedules | Cleared (`{}`) |
| `turotugma_pinch_hit_assignments` | `localStorage` + MySQL | Date-keyed active substitute assignments | Cleared |
| `turotugma_pinch_hit_absences` | `localStorage` + MySQL | Date-keyed teacher absence windows | Cleared |
| `turotugma_pinch_hit_cancelled` | `localStorage` + MySQL | Cancelled substitute audit history | Cleared |
| `turotugma_historical_school_years` | `localStorage` + MySQL + `historical_archives` SQL | Archived S.Y. registry (40+ yrs compacted in browser) | **Preserved** |
| `turotugma_rollover_audit` | `localStorage` + MySQL | Latest 35 rollover/checkpoint audit events | **Preserved** |
| `turotugma_admin_session` | **`sessionStorage` ONLY** | Tab-scoped Admin session w/ 30m idle & 8h expiry | Cleared on tab close/logout |
| `turotugma_sidebar_collapsed` | `localStorage` *(Local Only)* | Sidebar collapse state | Untouched |

---

## 14. Mistake-Prevention & Error-Handling Reference

All 24 automated interactive usability & mistake-prevention checks pass with `0` console or runtime errors:

| Potential Mistake / Failure | Active Guardrail Built Into TuroTugma |
|---|---|
| Navigating to `/dashboard` logged out or with stale `localStorage` token | Purges legacy `localStorage` key, rejects access, and redirects to `/login`. |
| Leaving Admin kiosk on Public Portal | **`Log Out (Admin)`** on portal clears session in-place; idle timeout locks after **30 mins**. |
| Accidental school name/ID overwrite | Protected behind **`Unlock Identity Fields`** lock + min length (`3`) & 6-digit ID validation. |
| Inverted operating hours (`Start >= End`) | Displays instant **`Reset to 07:30 AM – 05:00 PM`** one-click recovery. |
| Out-of-range Periods (`>10`) or Duration (`<20m`) | Automatically clamps `onBlur` (`1–10` periods, `20–120` mins) and adjusts breaks chronologically. |
| Grade sections `> 20` or `0` total sections | Input clamps to `20` (`Max limit (20)`); blocks saving `0` sections. |
| Contradictory Subject constraints | Blocks Double Period with `freq=1`, `Preferred Day` with `freq>1`, blank Name/Code, or duplicate codes. |
| Running Solver with missing setup | Overview locks Steps 5–6 (`LOCKED`); Generator **`Generate`** button stays `disabled=true`. |
| Deleting live Published timetable | Delete button is disabled on `Published` entries inside **Drafts** until replaced by a newer publish. |
| Public exposure of working drafts | `Final Time Tables` strictly filters to `turotugma_published_schedules`; drafts never appear publicly. |

---

## 15. Comprehensive Troubleshooting Guide & Operational Notes

| Symptom / Question | Root Cause | Exact Resolution |
|---|---|---|
| **`php artisan serve` says "Could not open input file: artisan"** | Laravel scaffolding is not used by TuroTugma; backend uses plain PHP in `api/`. | Start **Apache & MySQL** in **XAMPP Control Panel** and run `npm start` inside `frontend/` (or open the production build). |
| **Why do a few faculty show Underload/Unassigned (`DEVREAD`, etc.)?** | Under the Ratio-Adaptive engine, core departments with healthy ratios leave `0` unassigned; standalone 1–3h elective teachers (`DEVREAD` 1h) lack secondary expertise. | Add **Secondary Expertise** (e.g., `ENG` for `DEVREAD`, `MATH` for `ELEMALG`) in Faculty Management and click **Re-Generate**. |
| **`Slot Capacity Warning: Grade 7 SP-STEM (39/38)`** | `4 × 8 + 1 × 6 = 38` bell slots cannot fit `29` Universal + `10` SP-STEM elective slots (`39`). | Increase Friday **Shortened Session** periods to **`7`** (`39` slots) or **`8`** (`40` slots) in Scheduling Configurations. |
| **Teacher still appears in `Restrictions` after unchecking in Faculty** | Restrictions merge `config.constraints.teacherRestrictions` and `teacher.unavailablePeriods`. | Remove the restriction in **Schedule Generator → Restrictions** to clear both copies at once. |
| **`Generate` disabled or Overview Steps 5–6 `LOCKED`** | Missing Sections, Subjects, or Active Faculty matching that scope's grades (`G7–10` / `G11–12`). | Complete the highlighted `NEXT` setup stage first. |
| **Printed timetable lacks blue/yellow banners** | Browser Print preview disabled Background graphics. | Enable **Background graphics** in Print dialog (A4 Landscape), or click **`Export as PDF`**. |
| **`Export as PDF` feels slow** | Rendering all 31+ sections at `2×` canvas scale. | Filter by `Grade`, `Section`, or `Teacher` before exporting. |
| **Multi-device LAN changes not syncing** | Apache/MySQL stopped, MySQL password mismatch, or stale JS cache. | Start Apache & MySQL in XAMPP, verify `api/sync.php` credentials, and press **`Ctrl + Shift + R`**. |

---

*TuroTugma Smart Scheduling System • Official User & Administrator Manual (v2.0) • Diadi National High School (`300627`)*
