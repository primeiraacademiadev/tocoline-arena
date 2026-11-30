# TOConline contract inventory — evidence and history

**Current status (0.1.0):** V1 and synthetic V2 schema regression passed; all 30 operations are bound and independently tested on Virtual API 0.1.1. Actual consumer execution remains #5. V3 is not a gate. Sections describing earlier gaps are historical, not current capabilities. See [API reference](api-reference.md).

## Evidence and scope

Source: user-provided TocOnline-Postman-examples.json, collection TOConline Open API, request entries including duplicates, auxiliary resources, and earlier versions. Examples mostly dated 2024. This is evidence of example requests and observed responses, not a verified complete or current provider specification. No source collection, personal values, company identifiers, signed URLs or credentials are committed. No live requests were made. Adapter source was supplied separately as toconline.integration.7z; inspected src/toconline, src/operations and documentation/11-especificacao-toconline-simulator.md. No private source copied.

## Priority operations

| Method and path | Evidence | Open questions |
| --- | --- | --- |
| POST /api/customers | JSON:API object data.type=customers; attributes; 200 resource, 400 JA000 invalid NIF, 403 JA002 duplicate | Required fields, country-specific validation |
| GET /api/customers | 400 BROKER_MISSING_AUTHORIZATION_HEADER, 401 AUTH_INVALID_SESSION_ID | Successful list schema and NIF filter syntax not shown |
| GET /api/customers/{id} | 200 resource, 404 JA015 | ID format |
| POST /api/products | JSON:API object; type Product, item_code, item_description, sales_price, tax_code; 200 resource | Required attributes, duplicates |
| GET /api/products | Request only | Successful list response and filters |
| POST /api/services | JSON:API array of resources; type Service; 200 array | Single-object variant not verified |
| GET /api/services | 200 data array | Filters and pagination |
| POST /api/v1/commercial_sales_documents | Flat JSON; document_type, date, finalize, customer details, external_reference, lines; request only | Response envelope/status, line schema, finalization and reference semantics |
| GET /api/v1/commercial_sales_documents | Request only (trailing slash in example) | List schema, NIF/list filters, pagination |
| GET /api/v1/commercial_sales_documents/{id} | Request only | Response schema |
| GET /api/commercial_sales_documents | filter[status]=1 documented; legacy list request | Which API version adapter uses, filters |
| POST /api/v1/commercial_sales_receipts | Flat JSON header and lines with receivable_type, receivable_id, received_value; request only | Response, finalization, external reference, totals |
| GET /api/v1/commercial_sales_receipts | Request only | NIF and reference search, pagination |
| GET /api/v1/commercial_sales_receipts/{id} | Request only | Response schema |
| GET /api/taxes | filter[tax_country_region], filter[tax_code], filter[tax_percentage]; 200 examples | Adapter use |
| GET /api/commercial_document_series | filter[document_type], filter[prefix], filter[number]; 200 example | Adapter use |
| GET /api/units_of_measure | filter[unit_of_measure]; 200 example | Adapter use |
| GET /api/currencies/{id} | 200 example | Adapter use |

No token acquisition request identified in the collection; adapter source confirms OAuth below. Missing/invalid authorization responses are observed on GET customers, not assumed globally. Legacy sales document creation and retrieval use JSON:API envelopes and 200 responses; status 0 is draft, status 1 is finalized per request descriptions. Do not transplant these responses to v1 without evidence. The collection demonstrates external_reference on sales documents, not a proven uniqueness constraint, idempotency guarantee or receipt search capability.

## Historical transport compatibility (0.1.0 engine)

Virtual API v0.1.0 only accepts application/json in OpenAPI content and request validation. The collection explicitly uses application/vnd.api+json for v1 sales documents and receipts, with Accept application/json; numerous observed responses use application/vnd.api+json, optionally with charset. A vendor JSON media-type capability is required to preserve the wire contract. Authentication transport may need application/x-www-form-urlencoded; confirm from adapter before implementing. Scalar bracketed query keys are distinct from array/object query serialization: confirm actual adapter encoding and validate against the engine. Do not change production adapter headers to make a simulator pass.

## Original deferred scope (historical)

Purchases, supplier administration, bank accounts, email delivery, AT communication, signed print URLs, unrelated auxiliary resources and legacy mutations are not in the initial consumer-driven scope unless adapter inspection establishes a dependency. PDF content was initially deferred; synthetic PDF is now implemented. No fiscal certification or real issuance.

## Original acceptance gate (historical)

Adapter located; complete field-level schema and test-double reconciliation before acceptance. Match against the collection and current provider documentation where accessible. Mark discrepancies and unverified assumptions explicitly. Then author a sanitized OpenAPI contract, validate it with the supported engine release and keep unsupported behavior out of runtime until implemented. The current synthetic smoke route remains unchanged.

## Adapter reconciliation (source snapshot supplied 2026-11-29)

| Method | Path | Consumer behavior |
| --- | --- | --- |
| GET | /auth (relative to oauthUrl) | client_id, redirect_uri, response_type=code, scope=commercial; 302 Location, code not followed; optional HTML login scenario |
| POST | /token (relative to oauthUrl) | Basic auth, application/x-www-form-urlencoded, authorization_code or refresh_token, scope=commercial; JSON tokens |
| GET | /api/countries | filter[iso_alpha_2], status probe |
| GET | /api/tax_exemption_reasons | filter[code] |
| GET | /api/tax_exemption_reasons/{id} | exemption lookup |
| GET, POST | /api/customers | NIF filter, JSON:API object creation |
| GET, PATCH | /api/customers/{id} | read/update, main_address relationship |
| GET | /api/addresses/{id} | read |
| POST, PATCH | /api/addresses | create/update, body data.id for PATCH |
| GET, POST, PATCH | /api/products and /api/services | item_code filter; both create using data object, PATCH body data.id |
| GET | /api/products/{id}, /api/services/{id} | read and exemption relationship |
| GET, POST | /api/v1/commercial_sales_documents | document_no, external_reference, customer_tax_registration_number; flat creation body with lines and finalize |
| GET | /api/v1/commercial_sales_documents/{id} | read, optionally inline lines |
| GET | /api/commercial_sales_documents/{id}/lines | direct lines; fallback below |
| GET | /api/commercial_sales_document_lines | filter[document_id] |
| GET, POST | /api/v1/commercial_sales_receipts | customer_id, document_no, flat receipt with receivable lines |
| GET | /api/v1/commercial_sales_receipts/{id} | read; resolve customer NIF from customer resource |
| GET | /api/url_for_print/{id} | filter[type]=Document or Receipt, filter[copies]=1; returns URL |
| GET | simulated download path | PDF binary, no Authorization; never use actual provider URL |

Source references: src/toconline/oauthClient.ts, apiClient.ts, search.ts, temporalFilter.ts; src/operations/customers.ts, catalog.ts, invoices.ts, receipts.ts, printing.ts; documentation/11-especificacao-toconline-simulator.md.

Transport: commercial requests use application/vnd.api+json, Accept application/json, Bearer token. OAuth uses Basic plus form encoding. Must support 401 WWW-Authenticate: Bearer to distinguish safe write retry from unknown outcome. Test both with and without challenge. Pagination page[number], page[size]; optional links.next; scalar bracketed filters. Temporal filter expression variants and degradation exist in current code (temporalFilter.ts); older simulator document's no-date-filter assumption is insufficient. Receipt search by NIF resolves customers first; do not invent receipt external_reference. Service creation data object in adapter conflicts with Postman array example; treat as explicit configurable compatibility variant, not proven provider behavior. PDF was previously deferred but actual consumer has printing capability; include in scope, synthetic PDF only. No provider calls, real fiscal issuance or source archive publication.

Platform gaps: vendor JSON media types and form encoding confirmed needed; HTML and binary output, redirects/header fidelity, bracketed query handling and sensitive header/token redaction need verification against engine. Keep general capabilities in Virtual API; Arena implements provider behavior. Use Virtual Hosts for independent state; company routing and credentials within host require explicit design. Do not rely on custom headers from the production adapter without configuring a test-side routing mechanism.

## Acceptance decision (2026-11-29)

V1: structural and OpenAPI specification validation. V2: consumer wire-contract coverage, source/test reconciliation and synthetic regression cases. V3: fidelity validated progressively during legitimate production use; discrepancies are Arena bugs, with sanitized regression tests. V3 is not a gate for MVP 1. Never issue real documents solely to test the simulator. New provider capabilities are enhancements; generic engine gaps belong to Virtual API. The draft contract is in contracts/toconline.openapi.json (30 operations, 21 paths); operation-level evidence is A (observed example), B (inferred/partial), C (simulation convention). These labels do not certify every field or error status. Common errors and tolerant schemas are provisional. Engine execution and representative field-level schema regression were subsequently validated in PR #8; #2 is closed. This does not establish full provider fidelity.

## V2 follow-up: adapter resource readers and runtime 0.1.1

Reopened the supplied adapter snapshot. customers.ts, catalog.ts, invoices.ts, receipts.ts, printing.ts and resources.ts establish that writes use JSON:API data objects for master data, body data.id for address/product/service patches, flat document/receipt creation, and that the resource reader accepts singleton objects, arrays, and data envelopes regardless of endpoint. The contract now describes these read variants for all resource families, pagination links, included resources, and print URL ports as strings or numbers. The source is evidence for consumer tolerance, not for actual provider responses. V1, runtime startup and representative field-level fixture validation passed in PR #8. No provider credentials or actual documents used.

### Payload regression gate

Synthetic fixtures in tests/payloads.test.py are derived from the inspected adapter builders (customers.ts, catalog.ts, invoices.ts, receipts.ts, printing.ts, oauthClient.ts) and resources.ts readers. They check OpenAPI request/response schemas, not live provider behavior or the consumer executable. V2 integration execution remains in MVP 4 (#5). No real data is included. CI passed before MVP 1 acceptance.
