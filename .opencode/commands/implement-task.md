---
description: Implement one task from tasks/ (usage: /implement-task 05)
---
Implement TASK-$ARGUMENTS only, exactly as described in its task file and PLAN.md, following AGENT.md.

Reading rules (do not read whole large files):
1. Read AGENT.md.
2. Read `tasks/_global.md`.
3. Read `tasks/TASK-$ARGUMENTS.md` (this is the only task file you read).
4. Read `PROGRESS.md`. Every task listed on the `Depends:` line must be marked `[x]`. If one is not, stop and tell me.
5. Read ONLY the PLAN.md sections listed on the `PLAN refs:` line (find them by searching for their headings, then read just those parts). Do not read the whole PLAN.md.

Rules:
- Do not touch any other task.
- Write the tests first or together with the code, run them, and show me the result.
- Do not run any migration against real data: write the script and a dry-run only, and show me the result.
- Never read or print .env files or secrets. Never log tokens or passwords.
- No medical data anywhere.
- Add fr/en/ar keys for any new UI text or error code, and check Arabic RTL for UI changes.

When finished, list the files changed, the tests run, and anything that deviated from the plan, then stop. I will review and commit; I will update PROGRESS.md myself.