# Backend setup

The Express API uses PostgreSQL, not MongoDB. Deploy this directory to a Node.js host such as Render, Railway, Fly.io, or a VPS; the Vercel frontend must point `VITE_API_URL` to its `/api` URL.

Required environment variables:

```text
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/DATABASE
JWT_SECRET=generate-a-long-random-value
CORS_ORIGIN=http://localhost:5173,https://your-app.vercel.app
```

## LMS stage 1 commands

Run these from `backend/` after backing up the production database:

```powershell
npm run lms:migrate
npm run lms:seed-courses
$env:TEACHER_INITIAL_PASSWORD = 'a-long-unique-password'
npm run seed:teacher -- --name "Teacher Name" --email teacher@example.com
Remove-Item Env:TEACHER_INITIAL_PASSWORD
```

The migration is additive: it does not edit or delete legacy student/challenge data. The course seed creates exactly eleven inactive course shells and never creates questions. The teacher seed has no public HTTP endpoint, does not put the password in command history, and will not overwrite an existing teacher account.

## Stage 2 APIs

All LMS endpoints are served below `/api/lms`. Teacher routes require a teacher/admin JWT; student routes require a student JWT. The core routes are `GET /teacher/dashboard`, `GET|POST /teacher/students`, `GET|PATCH /teacher/courses`, `POST /teacher/assignments`, `PATCH /teacher/assignments/:id/revoke`, and `GET /student/me/courses`.

LMS assignments always reference the existing `students.id`. A student's legacy level is never converted into an LMS course assignment; only an explicit teacher assignment grants course access.
