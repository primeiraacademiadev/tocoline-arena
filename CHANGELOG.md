# Changelog

## 0.1.2

- ARENA-R1 (#17): interpret offsetless fiscal timestamp filters in Europe/Lisbon, preserve explicit offsets, apply Lisbon calendar-day casts and serialize fiscal timestamps as local wall time without offset. Internal UTC storage and date-only fields unchanged.
- Deterministic winter/summer and DST regression tests; independent consumer retest pending.

## 0.1.1

- ARENA-B1 (#13): finalize invoices by default when finalize is omitted; explicit drafts remain supported.
- ARENA-B2 (#14): support restricted ::date casts with UTC calendar-day semantics in fiscal filters, without SQL execution.
- Regression coverage for settlement without finalize and cast filters on invoices and receipts. Independent consumer retest pending.

## 0.1.0

Initial published Arena, based on Virtual API 0.1.1. Thirty synthetic provider operations: OAuth, account-scoped master data, invoices, receipts, allocations, temporal searches and synthetic PDF. Independent HTTP acceptance passed. Actual consumer integration remains issue #5. Ephemeral state and trusted test environments only. See [contract evidence](docs/contract-inventory.md) and [fiscal conventions](docs/mvp-3.md).
