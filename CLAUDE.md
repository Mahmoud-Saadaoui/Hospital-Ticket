# CLAUDE.md

Single-tenant appointment booking for one clinic or hospital. Plan: `docs/PLAN.md`. Work queue: `docs/TASKS.md` (finished tasks: `docs/TASKS-done.md`).

## Stack
- Backend: Node.js, Express 4, Mongoose 9, MongoDB replica set (transactions), Vitest + Supertest + mongodb-memory-server.
- Frontend: React 19, Vite, React Router 7, TanStack Query, Radix Themes, i18next, Vitest + Testing Library.

## Rules
- The code is the source of truth. Read it before asserting anything, and report any gap with the docs.
- One task at a time, in ID order, and one commit per task (`Txx: …`). Stop if a dependency is not `done`.
- Never store medical data. Doctors are directory records, not users.
- Roles are `admin`, `staff`, `patient`. The backend enforces role and specialty scope. Hiding UI is not security.
- Never log or return secrets, passwords, tokens, or full contact data. Never read or print `backend/.env`.
- No new dependency without a justification in the task and commit message.
- Every UI uses only the values in `DESIGN.md` (CSS variables in `frontend/src/index.css`): no raw colours, radii, shadows or durations. Light only, no dark mode.

## Conventions
- API errors: `fail(res, status, title, CODE)` from `backend/utils/apiError.js`, which produces `{status:"fail", data:{title, code}}`. Every new code gets an `ERROR_CODE_KEYS` entry (`frontend/src/utils/apiError.js`) and fr/en/ar strings.
- Backend layering: routes → controller → services → models.
- Frontend layering: `api/` → `hooks/` → `pages/`. No axios in pages or components.
- i18n: `frontend/src/locales/{fr,en,ar}.json` with identical keys. Arabic is RTL, so use logical CSS properties.

## Commands
```bash
cd backend  && npm run dev | npm test
cd frontend && npm run dev | npm test | npm run lint | npm run build
```

## Workflow per task
- Read the Index in `docs/TASKS.md`, then only the requested task's section. Do not read the whole file.
- Read only the `docs/PLAN.md` section the task refers to.
- Do not explore files outside the task's **Files** list unless necessary, and say why.
- While working, run only the task's tests: `npx vitest run <file>`.
- At the end, run in both `backend` and `frontend`: `npm test -- --reporter=dot 2>&1 | tail -40` and `npm run lint 2>&1 | tail -20`.
- In the task's commit, move its section to `docs/TASKS-done.md` and update its Index row.
- After the commit, write a manual test checklist **in Arabic**, in exactly this format, then stop. Do not start the next task on your own.

  ```
  ### اختبار يدوي: <ID>
  **التحضير:** (الحساب المطلوب، والبيانات التي يجب إنشاؤها مسبقاً، بسطر أو سطرين)
  | # | الخطوة | النتيجة المتوقعة |
  |---|---|---|
  | 1 | ... | ... |
  ```
  - 3 to 8 steps only, covering the task's acceptance criteria.
  - At least one failure case (for example a user without permission, or invalid input), and what must appear.
  - If the task changes the UI, include one step that checks it in Arabic (RTL).
  - Give the exact URL (for example `http://localhost:5173/admin/staff`) and the account type (admin, staff, patient).
  - If the task is backend-only and has no UI, give one ready-to-copy `curl` command with its expected result.
  - Do not explain what changed in the code. Output the checklist only.
