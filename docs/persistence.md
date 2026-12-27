# Fiscal scenario persistence

The Default Host may persist customers, addresses, products, services, invoices, receipts and sequences using Virtual API persistence format 1 / Arena schema 1. Accounts, countries, tax reference data and print configuration come from the configured fixtures; codes, sessions and print tickets are not restored. Account identifiers must remain stable. Reauthorize OAuth after restart.

Sequences are scoped by account, document type and series. Numbers allocated to failed operations can leave gaps. A dump preserves identifiers, relationships, balances and sequence high-water marks; unsaved operations can be lost. Save explicitly at test-session boundaries. The validator rejects inconsistent or cross-account relationships and sequence regressions within the dump.

The persistence-capable Virtual API 0.2.1 engine is pinned by digest in the Dockerfile and pulled anonymously by CI. The existing 0.1.1 SDKs remain compatible with the handler and management operations used here; the persistence declaration is supplied as JSON. Do not deploy or reset an existing environment to migrate its state. Capturing the existing scenario and deriving verified sequence high-water marks are separate operator work.

## Upgrade from Arena 0.2.1

The 0.2.4 release changes handlers and the published contract only (quoted filter expressions, the receipt collection customer filter, presented status 3 computed on read): persistence format 1, Arena schema 1, the same seven collections and engine digest; stored status values are unchanged; follow the same procedure as 0.2.2. The 0.2.3 release adds the synthetic control operation only (handlers and runtime contract): persistence format 1, Arena schema 1, the same seven collections and engine digest; follow the same procedure as 0.2.2. The 0.2.2 release changes handlers and the published contract only (JA011 on the v1 receipt listing, the JSON:API listing collections): persistence format 1, Arena schema 1, the same seven collections and the same engine digest. Follow the 0.2.1 procedure below: save and verify the dump, keep the volume, fixtures and restore configuration, never enable initialization for an existing scenario, verify readiness and restored identity, balances and sequences before admitting traffic, reauthorize ephemeral OAuth sessions.

## Upgrade from Arena 0.2.0

The 0.2.1 release retains persistence format 1, Arena schema 1 and the same seven collections. Before replacing the image in an existing persistent installation, explicitly save the current state and verify the dump and its stateId, revision, document identities and sequence high-water marks. Keep the existing persistence volume, account fixtures and restore configuration; do not enable initialization for an existing scenario. After restart, verify readiness and restored identity, balances and sequences before admitting new test traffic. Reauthorize ephemeral OAuth sessions. Do not repair historical documents or overwrite persisted catalog records as part of this upgrade. Seed changes affect newly initialized scenarios, not restored collections.

## Continuity acceptance

After building the Arena image locally as `tocoline-arena:ci`, run `node scripts/persistence-acceptance.mjs`. The harness creates its own uniquely named Docker container and volume and uses dynamically allocated loopback ports; it never accepts an external Arena URL. It removes its own resources on exit. The CI acceptance job runs the same harness against the published engine pinned by the Arena.

The test covers manual save, restart, container recreation, exact API and dump equality, new document numbering and identities, tenant and virtual-host isolation, session renewal, auto-save with dirty detection, retention, interrupted temporary file, missing state and incompatible latest dump. It does not validate the live Subscriber or migrate any UAT data.
