# BrainMantra website guide

This guide reflects the current BrainMantra application. BrainMantra has a legacy 100 Days of Abacus experience and a separate protected LMS layer. LMS courses are always assigned manually; a legacy level never grants LMS access automatically.

## Start here

1. Open the deployed website domain supplied by your administrator. Locally, the frontend normally runs at `http://localhost:5173`.
2. The first page is `/`, the student login page. Enter the existing student login ID and password.
3. A successful legacy student login opens `/welcome`; use the site navigation to enter the challenge, courses, profile, or LMS.
4. Teachers use the teacher login route exposed by the site’s teacher sign-in flow, then use `/teacher/lms`. There is no public teacher registration.
5. Incorrect credentials show a login error. Password reset is not currently implemented in the website; contact an administrator.
6. Log out using the visible **Log out** action on the relevant student or teacher screen.

### Account types

| Account | Purpose | Important rule |
| --- | --- | --- |
| Legacy student | Challenge, abacus progress, profile and existing history | Existing records are preserved. |
| LMS student | Assigned-course learning, assessments, results and updates | A teacher must explicitly assign a course. |
| Teacher | LMS course, student, assessment, grading and communication management | Access is limited to the teacher’s authorised levels. |
| Administrator | Administrative functionality | Admin access is not public registration. |

## Teacher workflow

### Course-first management

Teachers can open `/teacher/lms/courses` to see only their authorised LMS courses as cards, then open `/teacher/lms/courses/:courseId/students` for a course-scoped list of explicitly assigned students and their actual lesson/assessment progress. Administrators use the equivalent all-course routes at `/admin/lms/courses` and `/admin/lms/courses/:courseId/students`. The backend enforces the course permission; changing a URL does not grant a teacher another course's records.

Use `/teacher/lms/courses/:courseId/performance` (or `/admin/lms/courses/:courseId/performance`) for a course performance dashboard. It shows assignment/activity counts, published content, completion, assessment participation, released averages, pending grading, score distribution, assessment participation, and assigned-student progress. The page always presents a loading, error, or honest empty state; it never substitutes legacy challenge data for LMS activity.

Use `/teacher/lms/courses/:courseId/submissions` for course-specific LMS assessment attempts. Filter by assessment, student, and grading status, then open a protected attempt review. `/teacher/lms/courses/:courseId/questions` is the separate LMS question bank. It supports course-authorised question creation and filters; the legacy challenge Question Builder and Question Bank remain separate Admin Portal functions.

### Teacher course workspace

Open `/teacher/lms/courses/:courseId` from **My courses** to manage one authorised course. The workspace shows actual course metrics and a persistent navigation bar for Students, Content, Assessments, Question Bank, Submissions, Gradebook, Performance, Announcements, Calendar, and Reports. Content supports module/lesson creation and lesson publish/unpublish. Assessments support creation and publishing after questions have been added. The same server-side course ownership check applies to every destination.

The Content screen supports module and lesson editing, safe order controls, external resources, and a teacher preview. Delete is intentionally rejected when it would remove lessons or learner progress. The Assessments screen opens a draft builder where teachers can edit settings, select questions from that course only, review/remove/reorder attached questions, then publish. Published assessments stay read-only so assessment-question snapshots and historic attempts remain accurate.

### 1. Manage courses and students

1. Sign in as a teacher and open `/teacher/lms`.
2. Review the course list. BrainMantra has exactly **Level 1** through **Level 11**; teachers do not create additional levels.
3. Activate a course before assigning it.
4. In **Assign a course**, choose an active course, search existing students, select one or more students, optionally set a due date/instructions, then choose **Confirm assignment**.
5. Legacy level is information only. Do not expect `beginner`, `l1`–`l8`, `alumni`, or `gm` to assign an LMS course automatically.

### 2. Course content

Teachers manage modules, lessons, and external resource URLs through the protected LMS management screens/APIs. Students see only published modules and lessons in an active manually assigned course. Publishing a lesson notifies active assigned students. File-upload management is not a current LMS feature; use validated external resource URLs where available.

### 3. Assessments and question bank

Teachers create questions with supported types: multiple choice, multiple select, true/false, fill blank, short answer, long answer, and numerical. Create an assessment, add questions, then publish it. Objective questions are calculated by the server; short/long responses require teacher grading. Assessment availability, due date, duration, eligibility, and attempt limits are enforced by the server when configured.

### 4. Gradebook and grading

1. From the teacher workspace, choose **Open assessment gradebook**, or open `/teacher/lms/gradebook`.
2. Select an authorised course, then optionally select an assessment.
3. Use search, attempt status, result status, and sort controls. Results are paginated server-side.
4. In an attempt row, open the individual attempt route `/teacher/lms/attempts/:id`.
5. Read submitted answers. Automatic results show as automatic; pending descriptive answers show mark and feedback fields.
6. Enter marks within the displayed maximum, add question feedback and optional overall feedback, then choose **Save grading**.
7. Saving grades does **not** disclose them. Choose **Release result** only after confirming the result should be visible to the student.

### 5. Announcements, reports and calendar

At `/teacher/lms/workspace`, teachers can publish announcements to students currently assigned to the selected course, create events, review summary analytics, and download **CSV**, **XLSX**, or **Download Course PDF Report** exports. Exports are generated by the protected backend and contain released results only.

Open `/teacher/lms/calendar` for the calendar. Choose **Month**, **Week**, or **Agenda**, use **Previous**, **Next**, and **Today**, select a course, and create an event. Select an existing teacher-created event to edit it; use **Delete** only after the confirmation prompt. Assessment-generated dates are not teacher-editable events.

## Student workflow

### 1. Assigned courses

After login, open `/lms`. This page shows courses assigned by a teacher. If it says **No courses assigned yet**, the student must contact their teacher; legacy progress/level does not create LMS access.

Open a listed course to see only published modules and lessons. Complete a lesson using its completion action; progress is saved server-side. `/lms/progress` shows published lesson completion and released assessment averages.

### 2. Assessments and results

1. Open `/lms/assessments`.
2. Select **Start / Resume** for an available assessment.
3. Answer questions, use **Save answer**, navigate with **Previous** and **Next**, then submit.
4. Objective questions are graded automatically. Descriptive answers may remain pending until a teacher grades and releases them.
5. Open `/lms/results` to see only released results and feedback. Students cannot see answer keys, teacher grading tools, another student’s attempts, or unreleased results.

### 3. Updates

Open `/lms/updates` for **Announcements**, **Notifications**, and **Calendar**. Opening an unread announcement records its read state. Notifications can be marked individually or all at once. Calendar entries are only from courses with an active assignment, plus relevant published assessment dates.

## Practical lifecycle example

1. A teacher activates Level 1 and assigns a student.
2. The teacher publishes a module/lesson; the student can now view it and receives a lesson notification.
3. The student completes published lessons and opens an available assessment.
4. The server records answers and grades objective questions on submission.
5. The teacher saves descriptive marks and feedback in the gradebook.
6. The teacher releases the evaluated result; the student receives a result notification and can see it at `/lms/results`.
7. The teacher reviews progress and downloads a course report.

## Troubleshooting

| Problem | What to check |
| --- | --- |
| Cannot log in | Verify account credentials; ask an administrator because self-service reset is unavailable. |
| No LMS course | Teacher must activate and manually assign an LMS course. |
| Lesson/assessment missing | It may be draft, inactive, scheduled outside its availability, or not assigned/eligible. |
| Result missing | It may be pending manual grading or not yet released. |
| Teacher cannot edit an event/course | The teacher may not be authorised for that course level. |
| Export fails | Confirm the selected course is authorised and the teacher session has not expired. |
| Notification missing | Check the Updates page and verify the student still has an active course assignment. |

## Route and permission reference

| Path | Role | Purpose |
| --- | --- | --- |
| `/` | Student/visitor | Student sign-in |
| `/welcome`, `/challenge`, `/courses`, `/profile` | Student | Legacy BrainMantra experience |
| `/lms` | Authenticated student | Assigned LMS courses |
| `/lms/assessments`, `/lms/results`, `/lms/progress`, `/lms/updates` | Authenticated student | LMS learning, results, progress and updates |
| `/teacher/lms` | Authenticated teacher | Course and assignment management |
| `/teacher/lms/workspace` | Authenticated teacher | Reports, communication and summary data |
| `/teacher/lms/gradebook` | Authenticated teacher | Assessment-wise gradebook |
| `/teacher/lms/attempts/:id` | Authorised teacher | Detailed attempt grading |
| `/teacher/lms/calendar` | Authenticated teacher | Calendar management |
| `/teacher/lms/courses/:courseId/performance` | Authorised teacher | Course-scoped LMS performance |
| `/admin/lms/courses/:courseId/performance` | Administrator | All-course LMS performance |
| `/teacher/lms/courses/:courseId/submissions` | Authorised teacher | Course-scoped LMS assessment attempts |
| `/admin/lms/courses/:courseId/submissions` | Administrator | All-course LMS assessment attempts |
| `/teacher/lms/courses/:courseId/questions` | Authorised teacher | Course-scoped LMS question bank |
| `/admin/lms/courses/:courseId/questions` | Administrator | LMS question bank for any course |
| `/teacher/lms/courses/:courseId` | Authorised teacher | Unified course workspace and authoring entry point |

## Administrator/developer setup

Use Node.js, PostgreSQL, and the repository dependencies. Required environment variable names include `DATABASE_URL`, `JWT_SECRET`, `CORS_ORIGIN`, and `LMS_SCHEDULER_SECRET`. Run base migration, LMS migration, and course seed from `backend/`:

```powershell
npm run migrate
npm run lms:migrate
npm run lms:seed-courses
```

Create the first teacher through the CLI only:

```powershell
$env:TEACHER_INITIAL_PASSWORD = 'choose-a-strong-password'
npm run seed:teacher -- --name "Teacher Name" --email teacher@example.com
Remove-Item Env:TEACHER_INITIAL_PASSWORD
```

For the disposable local test database, set a local `DATABASE_URL` whose database name contains `test`, then run:

```powershell
npm run test:lms:integration
npm run test:lms:http
```

For locally testing each real role, use the guarded demo seeder documented in [DEMO-ACCOUNTS.md](./DEMO-ACCOUNTS.md). It creates only synthetic accounts in a local `*_test` database and explicitly assigns the demo student to Level 1; it cannot run against production.

For production, configure the Express backend with PostgreSQL and set the frontend `VITE_API_URL` to its `/api` base if it is not served through the same Vercel project. Run deadline reminders through an external scheduler using `POST /api/lms/internal/deadline-reminders` and the `x-lms-scheduler-secret` header. Production scheduling is deployment configuration, not automatically enabled by this repository.

## Current limitations

- No public teacher registration or self-service password reset.
- Assessment events are not editable calendar events.
- The guide describes implemented LMS screens; some content/question management UI may be delivered through existing teacher administration rather than a single consolidated page.
- Production deployment, scheduler activation, backups, and monitoring require hosting-provider configuration.
