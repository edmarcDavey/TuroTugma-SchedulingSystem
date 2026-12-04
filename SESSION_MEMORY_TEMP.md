# TEMPORARY SESSION MEMORY — READ ON RECOVERY & DELETE IMMEDIATELY AFTER

> **IMPORTANT CLEANUP INSTRUCTION:**
> This file is a temporary session handoff snapshot for **TuroTugma / SchedulingSystem** (`c:\xampp\htdocs\SchedulingSystem`).
> When starting the next conversation to resume work, instruct the assistant to read this file first, confirm what it remembers, and **delete `SESSION_MEMORY_TEMP.md` immediately afterward**.

---

## 1. School Context & User Preferences

- **Institution:** Diadi National High School (`DIADI NATIONAL HIGH SCHOOL`)
- **School Head / Signatory:** `GABRIEL C. ULLANI EdD`
- **Active Operation Mode:** `jhs_only` (Full-year master schedule; DepEd DO 009, s. 2026 3-term academic calendar UI serves as a display/SHS indicator rather than splitting JHS schedules).
- **Operational Scope:** TuroTugma does **not** track physical classrooms/rooms or student headcounts.
- **Standard Weekly Bell Setup (`dayAssignments`):**
  - **Blended Week Pattern:** Typically **4 Regular days** (`60m` periods, `8` periods/day) + **1 Shortened day** (`45m` periods, `6` periods/day — usually Friday, sometimes Monday) = `38` weekly slots (`270m`–`285m` per subject band depending on meetings/week).
  - Bell Configuration controls active slot duration (`07:30` start); individual subjects should never override Bell Config slot duration.
- **DepEd Curriculum & Load Rules:**
  - **DepEd DO 012 weekly targets:** `225m` Priority 5 (`ENG`, `MATH`, `SCI`, `VE`/`ESP`/`GMRC`), `200m` Flex-4 Option B / `225m` Option A (`<50m`), `135m` SP-STEM electives (`ELEMALG`, `ENVSCI`, `ICT-STEM`), `45m` HGP/Enrichment.
  - **DepEd DO 005 / RA 4670 teacher limits:** `30.0h/wk` standard Full-Time (`25.0h` classroom max for Class Advisers because `5.0h` advisory credit absorbs 1 HGP period; `26.0h` major ancillary; `20.0h` Part-Time).
- **UI & Workflow Preferences:**
  - Calm, scannable, minimalist layout (matching the homepage teacher view & card spacing).
  - Prefers **bidirectional One-Click Sync** (`Sync Meetings Up` / `Optimize Meetings Down`) between Scheduling Configurations and Curriculum Subjects rather than manual per-subject duration overrides.
  - Prefers concise answers with clear tables/summaries.

---

## 2. Summary of Completed Changes & Key Files

1. **MySQL & LAN Sync (`c:\xampp\htdocs\SchedulingSystem\api\sync.php`, `c:\xampp\htdocs\SchedulingSystem\frontend\src\xamppSync.js`)**
   - Added `historical_archives` MySQL table (`year_id`, `academic_year`, `label`, `status`, `is_live_snapshot`, `is_imported_backup`, `is_seed_reference`, `summary_json`, `payload_json`, `updated_at`) and `archives_fallback/` file fallback directory.
   - Added `GET` (`archives_list`, `archive_get`, `archives_export_all`) and `POST` (`archive_upsert`, `archive_delete`) actions in `api/sync.php`.
   - Added `OPERATIONAL_RESETTABLE_KEYS` and updated `pullAndReconcile` in `xamppSync.js` so stale LAN browser tabs remove cleared operational keys locally instead of re-uploading them after a Clean Reset.

2. **40-Year Archive Engine & Reuse Fixes (`c:\xampp\htdocs\SchedulingSystem\frontend\src\app\dashboard\historicalSchoolYears.js`)**
   - Bumped `ARCHIVE_SCHEMA_VERSION = 3` with lazy per-year MySQL archive sync (`stripArchiveBloat`, `buildArchiveSummaryCard`, `saveArchivePayloadToServer`, `deleteArchiveFromServer`, `loadFullHistoricalYear`, `syncHistoricalArchivesWithServer`, `createFullSystemBackupPayloadAsync`).
   - Kept `localStorage` archive metadata compact (~61 KB across 40 school years).
   - Fixed `extractHgpAdvisersFromPublishedSchedule` to parse both array and object-map (`sectionId|Day-Period`) published schedule formats (fixing `0 Advisers` display).
   - Fixed `reuseSectionsFromYear` to always ensure both `.jhs` and `.shs` keys exist.
   - Fixed Clean Reset to write `"{}"` / `"[]"` cleanly instead of empty/corrupted strings, removed duplicate `S.Y.` description prefixes, and widened valid years to `1950–2199`.

3. **Shared Blended Week & Bell Schedule Math (`c:\xampp\htdocs\SchedulingSystem\frontend\src\app\dashboard\bellScheduleMath.js`)**
   - Created single-source-of-truth module exporting: `clampBellMinutes`, `extractBellInfoFromLevelConfig`, `readStoredBellInfo`, `getDepEdSubjectRule`, `computeBlendedWeeklyMinutes`, `auditSubjectAgainstBell`, `auditSubjectsCatalogAgainstBell`, `syncSubjectsArrayToBell`, `getSlotMinutesForDay`, and `getDepEdMaxPeriodsForBell`.

4. **School Profile, Bell Config & Registry UI (`c:\xampp\htdocs\SchedulingSystem\frontend\src\app\dashboard\components\SchoolProfileSettings.js`)**
   - Added DepEd DO 009 3-term calendar indicator; Registry search, status filters, Cards-vs-Table toggle, and pagination (`6` cards / `10` table rows); status badges (`Archived`, `Current Checkpoint`, `Sample Data`, `Imported`).
   - Collapsed the Audit Log into an `Activity History (N)` drawer inside Backup & Recovery Hub.
   - Fixed `Periods Per Day (Max 10)` input so Backspace works smoothly (`onChange` allows `""`, `onBlur` + `periodCountError` clamps `1–10`).
   - Bumped `liveDataVersion` on Reuse actions for instant UI refresh.
   - Added whole-week blended curriculum audit (`subjectBellAudit`) and bidirectional One-Click Sync (`handleSyncSubjectsToBellDuration`).

5. **Subjects, Faculty, Dashboard Gating & Schedule Generator**
   - `frontend/src/app/dashboard/components/DashboardOverview.js`: Gated Guided Workflow Steps 5 & 6 behind `sectionsCount > 0 && subjectsCount > 0 && teachersCount > 0` with `READY` / `NEXT` / `PENDING` / `LOCKED` badges.
   - `frontend/src/app/dashboard/components/SubjectsManagement.js`: Locked `Slot Length` in Add/Edit form to read-only Bell Config display + blended weekly estimate; snapped `dailyMinutes` to Bell Config on save and CSV/Excel import; added bidirectional Whole-Week Bell Alignment sync banner.
   - `frontend/src/app/dashboard/components/FacultyManagement.js`: Updated `calculateTeacherLoads` to sum true day-aware contact minutes via `getSlotMinutesForDay(slotDay, bellInfo)`.
   - `frontend/src/app/dashboard/components/ScheduleGenerator.js`: Enforced all 3 prerequisites (`sections`, `subjects`, `activeTeachers`) in `handleGenerateSchedule` + Generate button; removed `getGeneratorPeriodMinutes` override; updated `buildSlots` and `buildJhsPeriodTimingMap` for per-day period counts and session-specific breaks; scaled solver/evaluator teacher load caps via `getDepEdMaxPeriodsForBell` and day-aware minutes; added Pre-Generation Bell & Curriculum sync banner.
   - Earlier UI/Print fixes preserved: `CurrentAssignmentView.js` (calm full-width row layout) and `TimeTables.js` (A4 landscape `1092px` print scaling without clipping).

---

## 3. Current Database & Build State

- **Latest Frontend Production Build:** `npm run build --prefix frontend` passed (exit `0`), generating `build\static\js\main.9c98019d.js` (`833.07 kB` gzip) and `build\static\css\main.243117fd.css` (`2.88 kB` gzip).
- **PHP Syntax Check:** `C:\xampp\php\php.exe -l api\sync.php` passed (exit `0`, no syntax errors).
- **Verification Scripts Run Earlier:** `verify_40yr_fixes.cjs` and `verify_bell_sync.cjs` both exited `0`.
- **MySQL (`turotugma_db`) Archive & Active State:**
  - `historical_archives['2026-2027']`: Real DNHS archive (`402,530` payload bytes) — `31` JHS sections, `16` JHS subjects, `64` faculty, `31` JHS Class Advisers, `55` Coordinators, `1,067` published assignments, `0` conflicts.
  - Pre-seeded sample/reference years in `historical_archives`: `2025-2026`, `2024-2025`, `2023-2024`.
  - Active `S.Y. 2027-2028` (`system_state`): Cleanly reset (`turotugma_sections_created = "{}"`, `turotugma_section_advisers = "{}"`, `turotugma_subjects = "[]"`, `turotugma_faculty = "[]"`, `turotugma_published_schedules = "{}"`, `turotugma_schedule_drafts = "[]"` at `2` bytes), while preserving School Profile (`DIADI NATIONAL HIGH SCHOOL`, `jhs_only`) and Bell Config (`60m Reg / 45m Fri`, `07:30`, `8` Reg periods / `6` Short periods).
  - Offline fallback snapshot remains at `c:\xampp\htdocs\SchedulingSystem\api\storage_fallback.json` (Nov 26, 2026 DNHS `2026-2027` dataset).

---

## 4. Critical Guardrails for Future Sessions

1. **Fetch Stub in Node Scripts:** Any Node verification script importing `historicalSchoolYears.js` **must** stub `global.fetch = async () => ({ ok: false })` **before** importing — otherwise `saveHistoricalSchoolYears()` fires live `POST` requests to `http://localhost/SchedulingSystem/api/sync.php`.
2. **Sections Object Shape:** `SectionsManagement.js` expects **both** `.jhs` and `.shs` keys to exist inside `turotugma_sections_created` even in `jhs_only` mode.
3. **Browser Hard Refresh:** Remind the user to hard-refresh (`Ctrl+Shift+R`) after `npm run build` so the browser loads fresh static bundles and pulls synced MySQL state.
4. **Delete This File After Recovery:** Once the user asks to recover context from `SESSION_MEMORY_TEMP.md`, confirm key points and delete this file from the workspace root.
