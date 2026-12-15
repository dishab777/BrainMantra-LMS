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

## Course-first portal redesign — increment 2

- The former blank legacy **Performance** tab is fixed: its API is now registered and failed legacy requests display an explicit message rather than a blank page.
- LMS performance is course-scoped at `/admin/lms/courses/:courseId/performance` and `/teacher/lms/courses/:courseId/performance`. It uses explicit assignments, published content, lesson progress, assessment attempts, released results, and pending grading from PostgreSQL.
- Administrators can select every seeded LMS course; teachers can select only course levels in their signed-in authorisation. The backend returns `403` before any unauthorised course data is queried.
- The legacy dashboard remains intact, but its metrics are labelled separately from the new LMS course overview. Course cards now link to course students and performance.
- Workspace and gradebook links retain the selected authorised course through the `course` query parameter.

## Course-first portal redesign — increment 3

- LMS assessment submissions are available per course at `/admin/lms/courses/:courseId/submissions` and `/teacher/lms/courses/:courseId/submissions`. The page reuses the protected gradebook-attempt API and links to protected attempt review/grading.
- LMS question banks are separate course resources at `/admin/lms/courses/:courseId/questions` and `/teacher/lms/courses/:courseId/questions`; question list responses deliberately omit answer keys.
- The Admin **Student Answers** section now explicitly switches between LMS assessment submissions and legacy challenge submissions. Legacy records/exports remain unchanged.
- Admin teacher management now exposes each teacher's LMS course responsibilities and explicit assigned-student/pending-grading summaries. Updating responsibilities remains the backwards-compatible `assigned_levels` authorization mechanism; no students, content, attempts, or assignments are deleted.

## Course-first portal redesign — increment 4

- `/teacher/lms/courses/:courseId` is the unified authorised course workspace. It retains the selected course through overview, content, assessment, question bank, submissions, gradebook, performance, announcements, calendar, and reports navigation.
- The workspace uses existing protected PostgreSQL APIs for content and assessment creation/publishing, and links to the established communication, calendar, grading, and report workflows rather than creating duplicate systems.
- Calendar now reads and writes its selected authorised course through `?course=:courseId` so direct navigation from a workspace retains context.
- Reordering, lesson editing, assessment editing, and assessment-question composition are still protected backend capabilities but do not yet have complete course-workspace controls; they remain the next authoring-focused increment.

## Course-first portal redesign — increment 5

- Course Content now supports module create/edit/delete-with-restriction, persisted module/lesson ordering, lesson create/edit/publish state, external resource addition, and teacher preview. Deletion remains blocked when lessons or progress history would be harmed.
- The assessment builder now supports safe draft-only detail editing, question attachment/removal/reordering, live total/question review, and publication confirmation. Published assessment details and immutable question snapshots are read-only.
- New ordering and draft-edit APIs perform ownership checks on the server and validate that submitted identifiers belong exactly to the authorised course/module/assessment.

### External dependencies

Production scheduler configuration, database backup/restore tests, monitoring, and deployed-domain verification require the hosting/database provider account. They are intentionally not simulated by repository code.
