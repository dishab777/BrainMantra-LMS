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
- Existing frontend hook dependency warnings should be refactored with stable callbacks only after component-level regression tests are available. They are not suppressed by this audit.

## Required checks

```powershell
cd backend
$env:DATABASE_URL = "postgresql://...@localhost:5433/..._test"
npm run test:lms:integration
npm run test:lms:http
node --check routes/lms.js

cd ..
npm run build
npx eslint src backend
git diff --check
```

The PostgreSQL commands must use a local disposable database with a name containing `test`; both LMS test runners reject non-local/non-test URLs.
