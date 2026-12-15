# Codebase audit — safety-first cleanup

## Active architecture

- Frontend: Vite + React, entered from `src/main.jsx` and routed in `src/App.jsx`.
- Backend: Express + PostgreSQL, entered from `backend/app.js`; LMS routes are in `backend/routes/lms.js`.
- Deployment: `vercel.json` defines the Vite app and `backend` Express service.
- Data lifecycle: `backend/migrate.js`, `backend/lms-migrate.js`, the course seed, and the CLI-only initial-teacher seed are essential maintenance entry points.
- Verification: `backend/test-lms-integration.js` and `backend/test-lms-http.js` are development-only but essential safety tooling.

## Classification results

| Classification | Findings | Decision |
| --- | --- | --- |
| Essential | `src/`, `backend/app.js`, active routes, migrations, seeds, lockfiles, Vite/Vercel configuration, `public/` assets | Retained. |
| Indirectly required | Environment examples, deployment configuration, CLI seeds, generated PWA configuration | Retained. |
| Development-only | LMS integration tests and backend diagnostic/maintenance scripts | Retained: several can change historical progress and require deliberate operator review. |
| Documentation/reference | README files and `docs/` | Retained. |
| Potentially redundant | Historical `api/` service, `scratch/` scripts, ad-hoc backend scripts, `dev-dist/`, and a tracked `node-v20.10.0-darwin-arm64` bundle | Retained pending explicit archival decision. Static references alone cannot prove operational/incident-response scripts are safe to remove. |
| Confirmed safe to remove | None removed in this audit. | Safety takes precedence over reducing file count. |

## Cleanup performed

- Added ignore rules for future `dev-dist/` preview output and downloaded macOS Node bundles. Existing tracked artifacts are intentionally not removed automatically.
- No dependency was removed: root and backend manifests have different runtime roles, and static import searches alone do not prove that a dependency is not required by a CLI or deployment build.
- No migrations, seed scripts, legacy files, student data tools, or deployment files were modified or removed.

## Findings and follow-up

- `scratch/` and several `backend/*fix*`, `*reset*`, `*check*`, and migration-adjacent scripts are potentially destructive maintenance tooling. They should be archived only after the project owner confirms they are no longer needed for historical-data recovery.
- `api/` is an older service path referenced by the legacy README, while current Vercel configuration routes to `backend/`. Retain it until production deployment history confirms it is no longer used.
- The tracked macOS Node distribution is not referenced by active package scripts, but removing a large tracked artifact is a material repository-history change; it was intentionally deferred.
- The three Stage 2 LMS effect warnings were refactored using stable callbacks and functional initial-course selection. They are covered by targeted lint, a production build, and LMS HTTP/integration tests; unrelated application-wide lint debt remains tracked separately.

## Stage 2 evidence update

Git history shows commit `e966ee3` moved internal API files into `backend/` to avoid Vercel Hobby serverless-function limits. Current `vercel.json` also targets `backend`, so `api/` is classified as **legacy deployment compatibility/reference**, not an active primary service. It remains retained because the legacy README and historical deployments may still reference it.

The tracked `node-v20.10.0-darwin-arm64` directory/archive has no match in active package scripts, Vercel configuration, or documentation. It is classified as a **likely downloaded local runtime artifact**. It is still retained until the owner explicitly approves removing this large tracked history artifact.

Maintenance scripts were not executed. Many are named for reset, repair, backfill, or progress operations and may update production-like data if pointed at the wrong database. They remain development/maintenance tooling; any future execution should be reviewed against a local/test `DATABASE_URL` first.

No Playwright or Cypress configuration/dependency is present. Browser automation was therefore not added speculatively: it would require choosing a framework, test accounts, and a non-production environment. The HTTP lifecycle test covers the LMS authorization, grading, release, calendar, and scheduler workflows; a browser smoke-test suite remains a deliberate follow-up rather than an unverified claim.

## Required checks

```powershell
cd backend
$env:DATABASE_URL = "postgresql://...@localhost:5433/..._test"
npm run test:lms:integration
npm run test:lms:http
node --check routes/lms.js

cd ..
npm run build
npx eslint src/pages/LmsTeacherWorkspace.jsx src/pages/LmsTeacherCalendarPage.jsx src/pages/LmsAttemptGradingPage.jsx
git diff --check
```

The PostgreSQL commands must use a local disposable database with a name containing `test`; both LMS test runners reject non-local/non-test URLs.

`npm run lint` is currently expected to fail outside this Stage 2 scope due to pre-existing issues in legacy backend/scratch scripts, generated `dev-dist/` output, and unrelated application pages. This audit neither suppresses those errors nor alters those files en masse.

## Stage 3 security and browser-test update

Repository-wide lint was re-run during Stage 3 and remains blocked by the same broad legacy/generated-code categories; the Stage 3 changed files are checked with targeted ESLint. Confirmed active LMS authorization gaps were fixed rather than suppressed: teacher course ownership is now checked before content, question, assessment, submission, and grading operations. Browser-test artifacts remain ignored, and the Playwright fixture refuses non-local/non-test database URLs.
