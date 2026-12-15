# LMS roadmap and verification status

## Source evidence

The repository's retained roadmap defines Stage 1–4 and a Stage 5C continuation. Git history contains the corresponding course-content, assessment, gradebook, calendar, notification, export, security, and browser-test increments. No original Stage 6 brief, TODO, or planning document exists in the checked repository history. Stage 6 below is therefore a proposed continuation, not a recovered historical requirement.

## Stage 5: gradebook, analytics, communication, calendar, reporting

| Area | Status | Evidence |
| --- | --- | --- |
| Gradebook, filtering, pagination, attempt details, manual grading, release | Implemented and HTTP/browser covered in core flows | LMS routes, gradebook pages, `test-lms-http.js` |
| Lesson completion and course/student analytics | Implemented and browser covered for lesson completion | LMS progress APIs/pages and Playwright |
| Announcements and idempotent notifications | Implemented; HTTP covered, browser coverage includes student updates | `event_key` uniqueness and updates page |
| Calendar month/week/agenda and event CRUD | Implemented and browser covered for create/delete | teacher calendar page and Playwright |
| CSV/XLSX/PDF reports | Implemented and HTTP covered for PDF authorization | protected report routes |
| Deadline execution | Endpoint implemented; scheduling is external deployment configuration | `LMS_SCHEDULER_SECRET` documentation |

## Proposed Stage 6: operational readiness and controlled demos

1. Local-test-only repeatable demo accounts using real authentication and explicit assignments.
2. Remove unsafe development authentication shortcuts.
3. Expand end-to-end coverage around real-role workflows and retain failure artifacts locally only.
4. Continue provider-side production readiness: scheduler, backups, monitoring, staging verification.

## Course-first portal redesign — active increment

The first implementation increment adds authorised course cards and course-scoped student management routes for both roles. It reports only database-backed assignment, published-content, assessment, and pending-grading counts. The legacy challenge-admin and teacher portals remain separate while their LMS equivalents are progressively reorganised; legacy question-bank data is not merged into LMS data.

### Completion criteria

- Demo seeder rejects production/non-local URLs and never creates public registration routes.
- Admin, teacher, and student authenticate against real tables with distinct roles.
- Demo student has an explicit assignment; legacy level is not used for access.
- Browser, HTTP, integration, build, and targeted-lint checks pass on the disposable database.

### External dependencies

Production scheduler configuration, database backup/restore tests, monitoring, and deployed-domain verification require the hosting/database provider account. They are intentionally not simulated by repository code.
