# TASK-09 — MongoDB version and index strategy

The TASK-09 script is read-only. It inspects MongoDB `buildInfo` when given an
approved URI, or uses an explicit/sample version for a dry-run. It never creates
or drops indexes and reports `writesPerformed: 0`.

The selected strategy is always equality-based when partial indexes are
supported:

```js
partialFilterExpression: { occupiesSlot: true }
```

This avoids `$in` status predicates and keeps the index definition compatible
with older supported MongoDB versions. The indexes are not applied by TASK-09;
they require the appointment fields, duplicate cleanup, and approval from later
tasks.

Planned indexes:

- unique `{doctorId: 1, appointmentDateUtc: 1}` for occupied slots;
- unique `{patientProfileId: 1, doctorId: 1, clinicLocalDateKey: 1}` for one
  active appointment per patient/doctor/clinic day.

For MongoDB versions older than 3.2, partial-index planning stops and reports
`transactional-guard-no-partial-index`; the booking service must use a
transactional guard until the deployment is upgraded.

Dry-run examples:

```bash
npm run migration:task09
node migrations/task09-index-strategy.js --dry-run --version 5.0.20
```

No real database command was run for this task.
