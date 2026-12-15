# Local demo accounts

Demo accounts are for the disposable local PostgreSQL database only. The seeder rejects production, remote hosts, and database names that do not contain `test`.

## Seed or reset the local demo accounts

```powershell
$env:DATABASE_URL = 'postgresql://...@localhost:5433/..._test'
$env:LMS_DEMO_PASSWORD = 'choose-a-local-demo-password-at-least-12-characters'
Push-Location backend
npm run seed:lms:demo
Pop-Location
Remove-Item Env:LMS_DEMO_PASSWORD
```

The command updates only the named synthetic accounts, explicitly assigns the demo student to Level 1, and never maps a legacy level automatically. Re-running with a new `LMS_DEMO_PASSWORD` resets only those synthetic accounts' passwords.

## Login routes

- All three accounts can use the unified login page: `http://localhost:5173/`.
- Admin dashboard: `/admin/dashboard`.
- Teacher dashboard: `/teacher/dashboard`; LMS dashboard: `/teacher/lms`.
- Student LMS dashboard: `/lms`.

Do not use these accounts or passwords in production, and do not commit a real password to documentation or source control.
