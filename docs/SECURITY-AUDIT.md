# LMS security audit

## Implemented and verified locally

- JWTs carry a role and expire after eight hours. Production startup now fails if `JWT_SECRET` is missing; the fallback is development-only.
- Student, teacher, and admin routes verify signed JWT roles server-side.
- LMS course access is assignment-based. Legacy student levels are never used for LMS authorization.
- Teacher course ownership is now enforced for course visibility and mutation, modules, lessons, resources, question-bank access, assessment creation/composition/publication, submissions, grading, reports, announcements, and calendar changes.
- Course performance endpoints apply the same ownership check before returning assignment, activity, progress, or assessment aggregates. Administrators may view all courses through their admin JWT; legacy performance data remains a distinct endpoint and data model.
- LMS course-submission and question-bank pages reuse protected staff APIs. Course ownership is checked server-side before attempt data or question-bank records are returned; question-list responses omit answer keys. Teacher course responsibilities can be changed only by an administrator through the established `assigned_levels` model.
- Course authoring validates ownership on every module, lesson, resource, assessment, and assessment-question mutation. Reordering requests must contain every current identifier exactly once; a question cannot be attached twice or across courses. Published assessments and their saved question snapshots are read-only, preserving historical attempts.
- Module and lesson deletion is intentionally restrictive: database foreign keys preserve dependent lessons, resources, and learner progress. Teachers can unpublish instead of destroying learner-visible history.
- Student attempt reads/answers/submissions are scoped to the signed-in student. Student payloads omit answer keys, and results require explicit teacher release.
- SQL queries use parameter binding. LMS notification event keys are unique, making publication/release/deadline notifications idempotent.
- Login endpoints are rate limited to 20 requests per 15 minutes per client. CORS rejects browser origins not listed in `CORS_ORIGIN`; non-browser scheduler/test calls without an Origin remain supported.
- The former hardcoded administrator test-login bypass was removed. Administrator authentication now always checks the `admin` table and password hash.
- Baseline response headers now include anti-framing, content-type, referrer, and permissions-policy protections.
- `LMS_SCHEDULER_SECRET` uses length-safe comparison before the deadline reminder action.

## Remaining deployment actions

- Set strong, distinct `JWT_SECRET`, `DATABASE_URL`, `CORS_ORIGIN`, and `LMS_SCHEDULER_SECRET` values in the backend host. Never expose them as `VITE_*` variables.
- TLS, HTTPS redirect/HSTS, provider firewall rules, database backups, log retention, and production error monitoring are hosting-provider controls and were not claimed as verified here.
- Tokens are stored in browser local storage by the existing application. Moving to secure, HttpOnly cookie sessions would be a larger authentication redesign and needs CSRF protection and migration planning.
- `cleanHtml` is a minimal server sanitizer. Keep LMS rich text plain where possible; a future rich-text feature should use a mature allow-list sanitizer with server-side tests.
