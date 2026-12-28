# Changelog

## 0.2.5

Behavioural fidelity against the read-only production probes of 2026-12-27 (Bruno 08). Everything is derived on read from persisted facts.

- Every finalized FR has its own non-standalone receipt, as in production: a distinct record, `RC FR<series>/<n>` for `FR <series>/<n>`, with the same date, customer and total, `standalone: false`, `deleted: false`, and one positive line to the FR. It appears in the receipt collection (by customer, number and date), is readable by id on v1 and printable. Its id is deterministic (UUID version 8 derived from the account and the FR id; no collision over 200 000 seeds or 10 000 FRs read through the collection), so it is stable across reads, restarts and restores and never equals a stored id. It is not stored: no RC number is consumed, and FRs saved by 0.2.3/0.2.4 get it too.
- Documents carry `receipts_ids`: the receipts that settle them, derived from the receipt lines (null when none, as for an open FT in production). An RC is `standalone: true`.
- Currency as in production: receipts no longer carry `currency_iso_code`; they carry `currency_id` (v1, a number) or `relationships.currency` `{type: currencies, id}` (JSON:API). Documents keep `currency_iso_code` and also carry `currency_id` / the currency relationship. New reference resource `GET /api/currencies` and `GET /api/currencies/{id}` (`iso_code`, `symbol`, `relationships.country`), seeded from `arena/database/currencies.json` (EUR = 1, USD = 2), not persisted. A code missing from the seed gives a null `currency_id` and a null relationship. Stored rows keep `currency_iso_code`; a new receipt stores the currency of the documents it settles (was always EUR) and is refused with 422 `INVALID_ALLOCATION` when they differ.
- Fix: boolean filter fields (`standalone`, `deleted`) never matched in 0.2.4 (`"receipts.standalone='false'"` returned nothing); they now compare as `true`/`false`.
- The JSON:API collections answer `{data}` with resources `{type, id, attributes, relationships.customer, relationships.currency}`, no links and no meta, as in production; the customer is a relationship, not an attribute. A page past the end is 200 `{"data":[]}`. The v1 listings keep their envelope.
- Status: unchanged from 0.2.4. The UAT qualification of 2026-12-28 reported status 1 for an FR and a paid FT because its readback used the Management API (stored rows, 0/1 by design), not the provider endpoints, which already answered 3. Regression coverage now pins detail, v1 listing and collection together.
- Persistence acceptance: readiness and state waits are bounded by a deadline (`ARENA_ACCEPTANCE_WAIT_MS`, default 120000 ms) instead of 60 attempts (15 s), end as soon as the engine reports the expected state, and fail at once on an unexpected terminal state. Assertions unchanged.
- Offline coverage `tests/fidelity.test.mjs`, with a persisted-state fixture shaped as 0.2.3/0.2.4 write it; `mvp3` and `production-regression` updated for the FR receipt and the collection envelope.

Consumer note: against this Arena a consumer sees what production shows. A receipt search by customer also returns the FRs' own receipts (`standalone: false`), and receipts have no currency code, only the currency id. A TocOnlineIntegration that reads `currency_iso_code` on receipts gets null (here and in production) and the Invoicing synchronizer defers those receipts (`MISSING_CURRENCY`); the TocOnlineIntegration must resolve the id through `/api/currencies/{id}`. Qualify both together before deploying in UAT; see the delivery report.

Open questions (not blockers for this release):
- The Invoicing synchronizer incorporates the FR's non-standalone receipt as a settlement of the FR, which is already settled at issue; whether that doubles a financial effect is not yet assessed.
- Voiding (status 4, `voided_reason`, voided receipts `deleted: true`) is observed in production but not simulated: the persisted state admits only status 0/1.

Operational notes: same Virtual API 0.2.1 engine, persistence format 1, Arena schema 1, the same seven collections; no migration and no reset. Upgrade like 0.2.4.

## 0.2.4

- Align with the read-only production probes of 2026-12-27 (V4). The filter expression is applied only between double quotes; a bare expression answers 400 JA011 (was applied). Error code for refused expressions: JA011 with `source.parameter` (was `INVALID_FILTER`).
- The expression grammar adds text and number equality, IN and BETWEEN on key fields, `''` escaping and up to eight AND conditions, besides the existing temporal comparisons. OR and `::text` are still refused.
- The JSON:API receipt collection refuses `filter[customer_id]` with 400 JA011, as in production; the customer is filtered with `"receipts.customer_id='…'"` (TocOnlineIntegration#1).
- `filter[document_no]` on the v1 sales-document listing is applied (production found an existing number on 2026-12-27). The empty answer of 2026-12-20 (V3) is no longer reproduced: it remains unexplained.
- Presented status: a finalized document with nothing pending (every FR, every fully paid FT) reads 3; receipts no longer carry `status` (`deleted` marks voiding). The stored status is unchanged (0/1), so persisted state, dumps and `validate-state` stay compatible.
- Offline coverage (`tests/filter-expression.test.mjs`); `mvp3` and `production-regression` updated to V4 (platform tests, not run in this change).

Consumer note: TocOnlineIntegration releases before this change send bare expressions and `filter[customer_id]` on the receipt collection; against this Arena their temporal and NIF receipt searches answer 400. Upgrade both together.

Operational notes: same Virtual API 0.2.1 engine, pinned by digest; persistence format 1, Arena schema 1, the same seven collections. The presented status 3 is computed on read, so stored documents, dumps, stateId and sequences are unchanged. Upgrade like 0.2.3: preserve the existing volume and stateId; save and verify the current dump before upgrading. Deploy with the TocOnlineIntegration release that sends quoted expressions (6b057bb or later). See [persistence](docs/persistence.md).

## 0.2.3

- Add the simulator control operation `createSyntheticSalesDocument` (`POST /__arena/accounts/{account}/sales-documents`, synthetic route outside the provider contract). It creates a sales document as if a person had issued it directly in the provider, for a named synthetic account. It uses the same validation, inline customer resolution, `SYN` numbering and persistence as `createInvoice`, without OAuth.
- The operation is reachable only with an associated virtual client, which only the Management API can create (Explorer or explicit association). Default Host consumers without `virtual-client` (the TocOnlineIntegration) get 403 `ARENA_CONTROL_PATH_ONLY`; the engine refuses unassociated clients with 409/410.
- It is idempotent by `external_reference` within the account (required, 422 when empty): a retry returns the existing document. An already ambiguous reference answers 409, and nothing is written.
- Handler, contract and HTTP (Explorer) coverage, including the Default Host as the E2E harness uses it (the existing OAuth session keeps working, the account sequence continues without gaps, existing documents are unchanged, the provider listener refuses and writes nothing) and the persistence continuity acceptance (the synthetic document is saved and restored). The provider contract is unchanged.
- Same Virtual API 0.2.1 engine, pinned by digest. No persistence format, schema or collection change; OAuth sessions are untouched.

Operational notes: the E2E harness (J-FPE-B) uses this operation through the Management API, so it needs no provider credentials. Upgrade like 0.2.2: preserve the existing volume and stateId; save and verify the current dump before upgrading. See [persistence](docs/persistence.md) and [operations](docs/operations.md).

## 0.2.2

- Model the production answers of the Subscriber qualification (2026-12-20): the v1 receipt listing with `filter[...]`/`page[...]` parameters answers 400 JA011; `filter[document_no]` on the v1 sales-document listing matches nothing (TocOnlineIntegration#1, #2).
- Serve the documented JSON:API listing collections `GET /api/commercial_sales_receipts` and `GET /api/commercial_sales_documents` (filters by customer, number, temporal expressions and paging; no embedded lines).
- Regression coverage for both (production-regression tests).
- Same Virtual API 0.2.1 engine, pinned by digest. No persistence format, schema or collection change.

Operational notes: TocOnlineIntegration with the collection-based searches requires this release; against 0.2.1 its receipt and number searches answer 422 (collection unavailable), never an empty result. The Subscriber qualification validator of this release requires the new capabilities; a 0.2.1 installation can only be validated in its compatibility mode, which never yields acceptance. Preserve the existing volume and stateId; save and verify the current dump before upgrading. See [persistence](docs/persistence.md).

## 0.2.1

- Resolve invoice customers by account-scoped NIF, creating an inline customer if absent and preserving existing identities; allow subsequent receipt allocation (A1, #25).
- Return effective catalog VAT and exemption attributes for products and services without rewriting persisted master data (A2, #25).
- Use published Virtual API 0.2.1 pinned by digest, with improved Virtual Host navigation and correlated transaction/log views (#38 in Virtual API).
- Add fiscal handler and HTTP regression coverage; retain existing scenario persistence schema and SDK compatibility.

Operational notes: no migration, reset or historical document repair is part of this release. Preserve the existing volume and stateId; save and verify the current dump before upgrading. Existing persisted catalog attributes are not overwritten by new seed files. Subscriber UAT qualification remains separate. See [persistence](docs/persistence.md).

## 0.2.0

- Use the published Virtual API 0.2.0 engine, pinned by digest.
- Opt-in manual and periodic full dumps for the Default Host with retention and fail-closed recovery. The default remains ephemeral.
- Preserve fiscal and master-data identities, balances, relationships and document sequence high-water marks; reject incompatible or inconsistent state.
- Keep OAuth sessions, print tickets, isolated hosts and runtime controls ephemeral.
- Integrated Docker acceptance verifies manual and automatic saves, restart and container recreation, sequence continuity, isolation, retention and invalid-state readiness.

Operational notes: unsaved changes can be lost. Migrating an existing scenario requires a separately verified export and sequence baseline before restarting it. Subscriber integration and UAT migration are not covered by this release. See [persistence](docs/persistence.md).

## 0.1.2

- ARENA-R1 (#17): interpret offsetless fiscal timestamp filters in Europe/Lisbon, preserve explicit offsets, apply Lisbon calendar-day casts and serialize fiscal timestamps as local wall time without offset. Internal UTC storage and date-only fields unchanged.
- Deterministic winter/summer and DST regression tests; independent consumer retest pending.

## 0.1.1

- ARENA-B1 (#13): finalize invoices by default when finalize is omitted; explicit drafts remain supported.
- ARENA-B2 (#14): support restricted ::date casts with UTC calendar-day semantics in fiscal filters, without SQL execution.
- Regression coverage for settlement without finalize and cast filters on invoices and receipts. Independent consumer retest pending.

## 0.1.0

Initial published Arena, based on Virtual API 0.1.1. Thirty synthetic provider operations: OAuth, account-scoped master data, invoices, receipts, allocations, temporal searches and synthetic PDF. Independent HTTP acceptance passed. Actual consumer integration remains issue #5. Ephemeral state and trusted test environments only. See [contract evidence](docs/contract-inventory.md) and [fiscal conventions](docs/mvp-3.md).
