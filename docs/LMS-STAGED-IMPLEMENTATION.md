# BrainMantra LMS staged implementation

## Stage 1 — foundation (this change)

- Adds isolated PostgreSQL LMS tables; existing student, challenge, progress, and response records are untouched.
- Seeds exactly eleven inactive course shells (`Level 1` through `Level 11`), with no generated questions.
- Adds a CLI-only first-teacher bootstrap; no public teacher registration route is introduced.

## Stage 2 — protected LMS access and assignment

- Adds JWT-protected student LMS access and teacher management APIs.
- Existing students are queried directly from the legacy `students` table; no duplicate identity or data migration is performed.
- Legacy levels remain historical metadata only. They are never mapped to LMS courses.
- Every existing student begins with zero LMS assignments. A teacher must activate a course and explicitly assign it before it is available.

## Stage 3 — portal and assessment flow

Build the teacher management screens, student assigned-course dashboard, autosaved attempts, server-side grading, and manual short-answer evaluation.

## Stage 4 — verification and deployment

Run integration tests against a disposable PostgreSQL database, build the frontend, and deploy the Express backend separately from Vercel. The deployed backend needs `DATABASE_URL`, a strong `JWT_SECRET`, and the Vercel frontend origin in `CORS_ORIGIN`; the Vercel frontend needs `VITE_API_URL` pointed to that backend's `/api` base URL.

## Existing-level mapping decision

No automatic legacy-level mapping is permitted. The LMS directory displays the original legacy level only to give teachers context for manual course assignment.

## Stage 5C — partial continuation

The following real-data workflows are available in this continuation:

- Student updates page at `/lms/updates`, with targeted announcements, persisted announcement read state, notification history, individual/all notification read actions, and assigned-course calendar dates.
- Teacher workspace at `/teacher/lms/workspace`, with course-scoped gradebook search, database-backed course metrics, announcement publication, calendar event creation/deletion, and CSV/XLSX course-progress exports.
- New management APIs enforce the teacher's `assigned_levels` claim (or admin access) against the selected LMS course level. They do not infer course access from a student's legacy level.
- Published announcements, explicit course assignments, assessment publication, result release, and lesson publication create idempotent student notifications using `lms_notifications.event_key`. CSV output is UTF-8 BOM encoded, escapes quotes/newlines, and prefixes spreadsheet formula-like values. XLSX output applies the same formula-value protection and uses readable worksheet headings and widths.

Course completion is defined only as completing every lesson currently published inside published modules of an active assigned course. On that transition, the assignment is marked `completed` and one idempotent completion notification is created. Manual grading intentionally does not notify a student until the teacher explicitly releases the result; this avoids exposing unreleased marks or feedback.

Deadline reminders are delivered by `POST /api/lms/internal/deadline-reminders`. Set `LMS_SCHEDULER_SECRET` on the backend and call this endpoint at least hourly using the matching `x-lms-scheduler-secret` header. The caller must be configured in the deployment platform; the repository cannot configure Vercel or an external scheduler on behalf of the deployment account.

New endpoints include `GET /teacher/analytics/:courseId`, `GET /teacher/gradebook/:courseId/students/:studentId`, `GET /teacher/reports/course/:courseId.{csv,xlsx}`, `GET|PATCH|DELETE /teacher/calendar`, `GET /teacher/announcements`, `POST /teacher/announcements/:id/publish`, and student notification unread-count/individual-read endpoints. All are below `/api/lms`.

Known incomplete Stage 5C work: deadline scheduling deployment, teacher calendar month/week views and editing controls, paginated assessment-wise gradebook detail views, PDF exports, and database-backed integration tests still require a disposable PostgreSQL `DATABASE_URL`. The current repository has no safe disposable database configured, so migration and full API integration testing have not been claimed as complete.
