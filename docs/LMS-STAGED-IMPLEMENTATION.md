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
