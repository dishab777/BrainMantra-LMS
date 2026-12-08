# BrainMantra LMS staged implementation

## Stage 1 — foundation (this change)

- Adds isolated PostgreSQL LMS tables; existing student, challenge, progress, and response records are untouched.
- Seeds exactly eleven inactive course shells (`Level 1` through `Level 11`), with no generated questions.
- Adds a CLI-only first-teacher bootstrap; no public teacher registration route is introduced.

## Stage 2 — protected LMS API

Implement teacher course/question management, student search and assignment APIs, and student JWT authentication. Existing students will retain their current IDs and legacy credentials; migration will be additive and opt-in, never destructive.

## Stage 3 — portal and assessment flow

Build the teacher management screens, student assigned-course dashboard, autosaved attempts, server-side grading, and manual short-answer evaluation.

## Stage 4 — verification and deployment

Run integration tests against a disposable PostgreSQL database, build the frontend, and deploy the Express backend separately from Vercel. The deployed backend needs `DATABASE_URL`, a strong `JWT_SECRET`, and the Vercel frontend origin in `CORS_ORIGIN`; the Vercel frontend needs `VITE_API_URL` pointed to that backend's `/api` base URL.

## Existing-level mapping decision

Legacy student values such as `beginner`, `l1`–`l8`, `alumni`, and `gm` do not map unambiguously to the requested eleven LMS levels. Stage 1 intentionally creates no LMS assignments. Before bulk assignment or automatic mapping, approve a mapping table so existing students are neither misassigned nor forced to register again.
