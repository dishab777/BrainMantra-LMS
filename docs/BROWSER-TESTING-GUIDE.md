# Browser testing guide

## What is implemented

Playwright runs the real Vite application, Express API, JWT authentication, and PostgreSQL LMS tables. It never uses mocked API responses. The global setup creates uniquely named synthetic teacher and student records, a Level 1 assignment, a published lesson, an objective assessment, an announcement, and a calendar event.

The setup refuses a `DATABASE_URL` unless it points to `localhost` or `127.0.0.1` and the database name contains `test`. Do not bypass this guard.

## One-time installation

```powershell
npm install
npx playwright install chromium
```

## Prepare the disposable database

```powershell
$env:DATABASE_URL = 'postgresql://brainmantra_test:use-a-long-local-test-password@localhost:5433/brainmantra_lms_test'
Push-Location backend
npm run migrate
npm run lms:migrate
npm run lms:seed-courses
Pop-Location
```

These migrations are additive. The E2E fixture only inserts synthetic records; it does not truncate or delete data.

## Run the tests

```powershell
$env:DATABASE_URL = 'postgresql://brainmantra_test:use-a-long-local-test-password@localhost:5433/brainmantra_lms_test'
npm run test:lms:e2e
```

Playwright starts the backend on port 5000 and Vite on port 5173 when they are not already running. Set `LMS_E2E_BASE_URL` only when deliberately testing a separately started local frontend. Never point it at production.

Use the interactive runner locally:

```powershell
npm run test:lms:e2e:ui
```

Failure screenshots, videos, traces, and the HTML report are written to ignored `test-results/` and `playwright-report/` directories.

## Covered browser workflows

- Student login, assigned course visibility, published lesson completion, objective assessment answer save/submission, unreleased-result gating, updates/calendar, logout, and protected-route redirect.
- An unassigned student attempting another student's assignment.
- Teacher unified login, LMS course visibility, calendar creation/deletion, and logout.
- HTTP coverage verifies course-performance data for an authorised teacher, rejects another teacher with `403`, and verifies that the separately labelled legacy performance endpoint responds.
- Browser coverage opens authorised teacher course submissions and question-bank routes. HTTP coverage verifies administrator-only teacher profile access and assessment-attempt filtering.
- Browser coverage opens an authorised teacher course workspace and its Content section, verifying that course context survives route navigation.
- The course workspace exposes module and lesson authoring, status controls, ordering, safe deletion, resource links, previews, and a draft assessment builder. The HTTP workflow suite verifies the server-side mutation, ownership, ordering, duplicate-question, immutable-publication, and safe-delete rules behind those controls.
