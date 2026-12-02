# TASK-36 — Optional single-use printed claim code

Release: After pilot | Size: M
Depends: TASK-22, TASK-33
PLAN refs: §4 WalkInClaim; §3 Walk-in link; §5 Staff workspace/scanning (link-user)

Read `tasks/_global.md` first. Do not touch any other task.

## Main files
`WalkInClaim`, `/auth` or `/users` claim endpoint, patient claim UI; fr/en/ar/RTL check

## Tests
Hashed short-lived code, replay/expiry/rate tests; never phone-only.
