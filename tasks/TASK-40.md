# TASK-40 — Email verification, resend cooldown/rate limits, password/reset tokens for patients

Release: After pilot | Size: L
Depends: TASK-07, TASK-08, TASK-18
PLAN refs: §4 EmailVerification/PasswordReset; §5 Authentication and account; §7 step 11

Read `tasks/_global.md` first. Do not touch any other task.

## Main files
User/auth routes under `/auth`, rate limiter, frontend auth pages; fr/en/ar/RTL check

## Tests
Existing users and admin-created staff remain grandfathered; new patient registrations verify; anti-enumeration/expiry tests.
