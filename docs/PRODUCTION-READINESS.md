# Production readiness checklist

## Before deployment

1. Provision a PostgreSQL database with restricted network access, automated backups, and a tested restore procedure.
2. Configure the backend service variables:

   ```text
   NODE_ENV=production
   DATABASE_URL=postgresql://...
   JWT_SECRET=<long-random-server-only-secret>
   CORS_ORIGIN=https://your-frontend-domain.example
   LMS_SCHEDULER_SECRET=<different-long-random-server-only-secret>
   ```

3. Configure only the frontend's public API base when the API is on another domain:

   ```text
   VITE_API_URL=https://your-api-domain.example/api
   ```

   Leave it unset for same-domain `/api` routing. Do not place database or JWT secrets in Vite variables.
4. Run migrations against a backup-tested staging database first, then production in this order:

   ```powershell
   Push-Location backend
   npm ci
   npm run migrate
   npm run lms:migrate
   npm run lms:seed-courses
   Pop-Location
   ```

   The LMS seed verifies the fixed 11 course shells and does not map legacy levels or create student assignments.

## Vercel and routing

`vercel.json` routes `/api/*` to the Express `backend` service and all other paths to the Vite app. Confirm the Vercel project supports the configured services model, has the backend variables above, and serves `GET /api/health` successfully after deployment.

Deploy frontend and backend from the same reviewed commit. Keep the prior successful deployment available for rollback; if a rollback follows a migration, use an additive forward fix rather than reverting schema blindly.

## Deadline scheduler

Configure Vercel Cron or an external scheduler to make an hourly request:

```text
POST https://your-domain.example/api/lms/internal/deadline-reminders
x-lms-scheduler-secret: <LMS_SCHEDULER_SECRET>
```

Expected success body contains `"success": true`. A missing/wrong secret returns 401. Notification `event_key` uniqueness prevents duplicate 24-hour notices across retries.

## Post-deployment verification

1. Confirm `/api/health` returns `status: ok`.
2. Log in with a non-production verification student and teacher.
3. Confirm an assigned student can access only their course and cannot see unreleased results or answer keys.
4. Confirm an unauthorized teacher receives 403 from a different course's LMS endpoint.
5. Trigger the scheduler once with the secret through the scheduler provider, then inspect logs and notifications.
6. Verify backups, error monitoring, database connection usage, and restore documentation with the hosting/database providers.

## Operations

Configure provider log retention and alerting for 5xx responses, failed scheduler invocations, database connection exhaustion, and authentication-rate-limit spikes. Maintain a support path for password resets and account corrections; self-service password reset is not currently implemented.
