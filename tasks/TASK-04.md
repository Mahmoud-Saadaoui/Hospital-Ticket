# TASK-04 — Standardize error codes and safe logging

Release: Release 1 | Size: S
Depends: TASK-00
PLAN refs: §2.2 API errors; §5 intro

Read `tasks/_global.md` first. Do not touch any other task.

## Backend files
error handler, error utilities, touched controllers

## Frontend files
`apiError.js`, fr/en/ar keys and RTL check if error UI changes

## Migration
none

## Tests
Stable envelope/code, redaction, translation parity.

## Risks
Existing fallback changes.
