# TASK-30 — Print/reprint ticket and audit

Release: Release 1 | Size: M
Depends: TASK-28
PLAN refs: §4 TicketPrintAudit; §5 Staff workspace/scanning (print)

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
print controller/routes under `/appointment`, `TicketPrintAudit`

## Frontend files
thermal print view/stylesheet; translated actions and RTL check

## Migration
none

## Tests
Payload, reprint log, no secret exposure.

## Risks
Printer CSS variation.
