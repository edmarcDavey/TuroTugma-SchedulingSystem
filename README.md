# TuroTugma — Smart Scheduling System

Automated timetable generation, DepEd workload governance, and substitute ("Pinch-Hit") management platform built for **Diadi National High School (`300627`)** — aligned with DepEd **MATATAG (DO 012)**, **Strengthened SHS (DO 017, s. 2026)**, **Teacher Workload (DO 005, s. 2024 / RA 4670)**, and **DO 009 / DO 001**.

---

## Quick Links

- **Codebase Map & Defense Lookup:** [ARCHITECTURE.md](ARCHITECTURE.md)
- **Complete User Manual (Markdown):** [docs/USER_MANUAL.md](docs/USER_MANUAL.md)
- **Complete User Manual (8pt Print PDF w/ Screenshots):** [docs/TUROTUGMA_User_Manual.pdf](docs/TUROTUGMA_User_Manual.pdf)
- **Excel/CSV Import Templates:** [`sample-data/`](sample-data/)

---

## Running Locally (XAMPP + React)

1. Start **Apache** and **MySQL** in the **XAMPP Control Panel** (`turotugma_db` and its 6 tables auto-provision on first request to `api/sync.php`).
2. Development mode (`frontend/`):
   ```bash
   cd frontend
   npm install
   npm start
   ```
3. Production build (served via Apache `http://localhost/SchedulingSystem/` or `frontend/build`):
   ```bash
   npm run build --prefix frontend
   ```
4. Default Admin Login (`/login`): **Employee ID:** `EMP001` (or `admin`) • **Password:** `admin123`

---

## Key Capabilities

- **6-Stage Automated Timetable Solver:** Consolidated Plantilla allocation, fixed day/period locks (HGP Monday P1), Latin-square placement, max-3-consecutive teacher break guard, intra-day compaction, horizontal row alignment swaps, and SPA multi-teacher breakouts.
- **DepEd Compliance Built-In:** Blended Regular/Shortened bell configurations (`60m` Mon–Thu / `45m` Fri), bidirectional One-Click Curriculum Sync, day-aware DO 005 workload tracking (`30h`/`25h` adviser/`20h` part-time caps), and A4 Landscape Classroom/Teacher PDF exports.
- **Pinch-Hit Finder & Historical Archives:** Non-destructive daily substitute matching (`100`-point scoring rubric) with A4 Portrait Formal Memoranda, plus 40+ year MySQL-backed School Year Rollover & Backup Hub.
