---
description: Implement one task from TASKS.md (usage: /implement-task 05)
---
Implement TASK-$ARGUMENTS only, exactly as described in TASKS.md and PLAN.md, following AGENT.md.

Reading rules: read AGENT.md, then read ONLY the TASK-$ARGUMENTS section in TASKS.md and only the parts of PLAN.md that this task refers to. Do not read the whole files.

Rules:
- Do not touch any other task. If the task depends on something missing, stop and tell me.
- Write the tests first or together with the code, run them, and show me the result.
- Do not run any migration against real data: write the script and a dry-run only, and show me the result.
- Never read or print .env files or secrets. Never log tokens or passwords.
- No medical data anywhere.
- Add fr/en/ar keys for any new UI text or error code, and check Arabic RTL for UI changes.

When finished, list the files changed, the tests run, and anything that deviated from the plan, then stop. I will review and commit.
