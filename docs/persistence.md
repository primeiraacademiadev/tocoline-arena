# Fiscal scenario persistence

The Default Host may persist customers, addresses, products, services, invoices, receipts and sequences using Virtual API persistence format 1 / Arena schema 1. Accounts, countries, tax reference data and print configuration come from the configured fixtures; codes, sessions and print tickets are not restored. Account identifiers must remain stable. Reauthorize OAuth after restart.

Sequences are scoped by account, document type and series. Numbers allocated to failed operations can leave gaps. A dump preserves identifiers, relationships, balances and sequence high-water marks; unsaved operations can be lost. Save explicitly at test-session boundaries. The validator rejects inconsistent or cross-account relationships and sequence regressions within the dump.

The persistence-capable Virtual API 0.2.0 engine is pinned by digest in the Dockerfile and pulled anonymously by CI. The existing 0.1.1 SDKs remain compatible with the handler and management operations used here; the persistence declaration is supplied as JSON. Do not deploy or reset an existing environment to migrate its state. Capturing the existing scenario and deriving verified sequence high-water marks are separate operator work.
