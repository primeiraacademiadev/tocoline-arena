# TOConline contract inventory — draft

## Evidence and scope

Source: user-provided TocOnline-Postman-examples.json, collection TOConline Open API, 153 request entries including duplicates, auxiliary resources, and earlier versions. Examples mostly dated 2024. This is evidence of example requests and observed responses, not a verified complete or current provider specification. No source collection, personal values, company identifiers, signed URLs or credentials are committed. No live requests were made. Adapter source has not yet been located in the accessible repositories; reconciliation with its actual wire contract remains mandatory before acceptance.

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

No token acquisition request identified in the collection. Missing/invalid authorization responses are observed on GET customers, not assumed globally. Legacy sales document creation and retrieval use JSON:API envelopes and 200 responses; status 0 is draft, status 1 is finalized per request descriptions. Do not transplant these responses to v1 without evidence. The collection demonstrates external_reference on sales documents, not a proven uniqueness constraint, idempotency guarantee or receipt search capability.

## Transport compatibility

Virtual API v0.1.0 only accepts application/json in OpenAPI content and request validation. The collection explicitly uses application/vnd.api+json for v1 sales documents and receipts, with Accept application/json; numerous observed responses use application/vnd.api+json, optionally with charset. A vendor JSON media-type capability is required to preserve the wire contract. Authentication transport may need application/x-www-form-urlencoded; confirm from adapter before implementing. Scalar bracketed query keys are distinct from array/object query serialization: confirm actual adapter encoding and validate against the engine. Do not change production adapter headers to make a simulator pass.

## Deferred

Purchases, supplier administration, bank accounts, email delivery, AT communication, signed print URLs, unrelated auxiliary resources and legacy mutations are not in the initial consumer-driven scope unless adapter inspection establishes a dependency. PDF content is not simulated. No fiscal certification or real issuance.

## Acceptance gate

Locate TocOnlineIntegration provider adapter and tests; enumerate each actual HTTP operation, request headers, auth, queries, body, consumed response fields and errors. Match against the collection and current provider documentation where accessible. Mark discrepancies and unverified assumptions explicitly. Then author a sanitized OpenAPI contract, validate it with the supported engine release and keep unsupported behavior out of runtime until implemented. The current synthetic smoke route remains unchanged.
