# Fiscal scenario persistence

The Default Host may persist customers, addresses, products, services, invoices, receipts and sequences using Virtual API persistence format 1 / Arena schema 1. Accounts, countries, tax reference data and print configuration come from the configured fixtures; codes, sessions and print tickets are not restored. Account identifiers must remain stable. Reauthorize OAuth after restart.

Sequences are scoped by account, document type and series. Numbers allocated to failed operations can leave gaps. A dump preserves identifiers, relationships, balances and sequence high-water marks; unsaved operations can be lost. Save explicitly at test-session boundaries. The validator rejects inconsistent or cross-account relationships and sequence regressions within the dump.

The persistence-capable Virtual API 0.2.0 engine is pinned by digest in the Dockerfile and pulled anonymously by CI. The existing 0.1.1 SDKs remain compatible with the handler and management operations used here; the persistence declaration is supplied as JSON. Do not deploy or reset an existing environment to migrate its state. Capturing the existing scenario and deriving verified sequence high-water marks are separate operator work.

## Continuity acceptance

After building the Arena image locally as `tocoline-arena:ci`, run `node scripts/persistence-acceptance.mjs`. The harness creates its own uniquely named Docker container and volume and uses dynamically allocated loopback ports; it never accepts an external Arena URL. It removes its own resources on exit. The CI acceptance job runs the same harness against the published engine pinned by the Arena.

The test covers manual save, restart, container recreation, exact API and dump equality, new document numbering and identities, tenant and virtual-host isolation, session renewal, auto-save with dirty detection, retention, interrupted temporary file, missing state and incompatible latest dump. It does not validate the live Subscriber or migrate any UAT data.
