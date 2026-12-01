# TASK-01 — Backup, inventory, and duplicate report

## Safety contract

The TASK-01 script is report-only. It requires `--dry-run`, performs zero writes,
does not create indexes, does not alter collections, and does not resolve
duplicates. No real-data command was run as part of this task.

The duplicate report must be reviewed and approved before TASK-06 creates
ContactRegistry records or unique constraints. Conflicts are reported for
manual resolution; no destructive action is allowed.

## Backup before any future migration

Run from an approved maintenance environment, with the URI supplied through a
secret manager or shell environment. Never place the URI in source control or
print it:

```bash
mkdir -p backups/<timestamp>
mongodump --uri "$DATABASE_URI" \
  --archive="backups/<timestamp>/hospital-ticket.archive.gz" \
  --gzip
```

Validate the archive and record the backup owner, timestamp, database version,
and restore target. The rollback operation is a restore into an isolated
database first:

```bash
mongorestore --uri "$RESTORE_URI" \
  --archive="backups/<timestamp>/hospital-ticket.archive.gz" \
  --gzip
```

Do not restore over production without explicit approval and a second backup.

## Dry-run report

Use the deterministic sample without connecting to MongoDB:

```bash
npm run migration:task01
```

For an approved read-only inventory against a database, provide the URI through
the environment and keep the mandatory dry-run flag:

```bash
node migrations/task01-inventory-report.js --dry-run --uri "$DATABASE_URI" \
  --output "reports/task-01.json"
```

The report includes collection counts, indexes, detected timezone, normalized
duplicate groups, missing contact fields, duplicate specialties, duplicate
doctor/date slots, duplicate barcodes, orphan relationships, invalid dates,
and `writesPerformed: 0`.

## Rollback and ownership

- Owner: the clinic deployment operator designated before the first production
  migration.
- Rollback for this task: delete only the local report artifact; the database is
  unchanged. Restore from the verified archive only through the approved
  maintenance procedure.
- Do not proceed to ContactRegistry/index creation until the report is reviewed,
  conflicts are resolved or explicitly accepted, and the backup is verified.
