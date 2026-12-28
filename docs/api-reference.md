# API reference — 0.1.2

This is a consumer-derived simulation contract, not official provider documentation. See the [OpenAPI source](../contracts/toconline.openapi.json) for parameters, schemas and status declarations. Handlers implement a subset of provider semantics; documented schema variants do not guarantee that every variant is emitted or accepted by a handler.

| Method | Path | Operation ID |
| --- | --- | --- |
| GET | `/oauth/auth` | `authorize` |
| POST | `/oauth/token` | `token` |
| GET | `/api/customers` | `listCustomer` |
| POST | `/api/customers` | `createCustomer` |
| GET | `/api/customers/{id}` | `getCustomer` |
| PATCH | `/api/customers/{id}` | `updateCustomer` |
| GET | `/api/products` | `listProduct` |
| POST | `/api/products` | `createProduct` |
| PATCH | `/api/products` | `updateProduct` |
| GET | `/api/products/{id}` | `getProduct` |
| GET | `/api/services` | `listService` |
| POST | `/api/services` | `createService` |
| PATCH | `/api/services` | `updateService` |
| GET | `/api/services/{id}` | `getService` |
| GET | `/api/countries` | `listCountry` |
| GET | `/api/tax_exemption_reasons` | `listTaxExemption` |
| GET | `/api/tax_exemption_reasons/{id}` | `getTaxExemption` |
| GET | `/api/currencies` | `listCurrency` |
| GET | `/api/currencies/{id}` | `getCurrency` |
| POST | `/api/addresses` | `createAddress` |
| PATCH | `/api/addresses` | `updateAddress` |
| GET | `/api/addresses/{id}` | `getAddress` |
| GET | `/api/v1/commercial_sales_documents` | `listInvoice` |
| POST | `/api/v1/commercial_sales_documents` | `createInvoice` |
| GET | `/api/v1/commercial_sales_documents/{id}` | `getInvoice` |
| GET | `/api/v1/commercial_sales_receipts` | `listReceipt` |
| POST | `/api/v1/commercial_sales_receipts` | `createReceipt` |
| GET | `/api/v1/commercial_sales_receipts/{id}` | `getReceipt` |
| GET | `/api/commercial_sales_documents/{id}/lines` | `getInvoiceLines` |
| GET | `/api/commercial_sales_document_lines` | `listInvoiceLines` |
| GET | `/api/url_for_print/{id}` | `printLink` |
| GET | `/public-file/{token}` | `downloadPdf` |

Commercial writes use JSON:API envelopes for master data and flat JSON for invoices/receipts; both application/json and application/vnd.api+json are declared where appropriate. Authorization uses a Bearer token. OAuth token requests use Basic authentication and URL-encoded scalar fields. Master data reads return data envelopes; fiscal reads return flat records and data lists.

Pagination uses page[number] and page[size] (default 100, max 1000). The v1 listings answer `{data, links}` with links.next relative or null. The JSON:API collections (`/api/commercial_sales_documents`, `/api/commercial_sales_receipts`) answer `{data}` only, as in production (2026-12-27): no links and no meta; each item is a resource `{type, id, attributes, relationships.customer, relationships.currency}`; a page past the end, or an empty filtered result, is 200 `{"data":[]}`. A consumer pages until a short or empty page. Fiscal filter expressions are applied only when the whole expression is wrapped in double quotes (`filter="documents.date>'2026-11-01'::date"`), as observed in production on 2026-12-27; a bare expression answers 400 JA011. Inside the quotes, conditions optionally qualified by documents/receipts are joined by AND (up to eight, 2048 characters): text or number equality and IN on key fields (id, document_no, document_type, customer_id, customer_tax_registration_number, external_reference, status, standalone, deleted), with `''` escaping a quote; comparisons and BETWEEN on date, created_at and updated_at, with optional ::date casts (Europe/Lisbon calendar days on fields). Anything else (OR, ::text, other fields) answers 400 JA011. External reference is searchable on invoices, not a uniqueness constraint. The receipt collection refuses `filter[customer_id]` (400 JA011); receipts are filtered by customer with `"receipts.customer_id='…'"`.

Presented status (V4, 2026-12-27): sales documents read 0 (draft), 1 (finalized, something pending) or 3 (finalized and settled: every FR and every fully paid FT); the stored status stays 0/1. Receipts carry no status; `deleted: true` marks a voided receipt.

Documents and receipts (0.2.5, production 2026-12-27): a document carries `receipts_ids`, the receipts that settle it (null when none). An RC is `standalone: true`. Every finalized FR has its own non-standalone receipt (`standalone: false`), numbered `RC FR<series>/<n>` after `FR <series>/<n>`, with the FR's date, customer and total and one positive line to the FR; it is listed in the receipt collection, readable by id and printable, and is derived from the FR on read (never stored). Currency (0.2.5, production 2026-12-27): documents carry `currency_iso_code` and the currency id; receipts carry only the id, never `currency_iso_code`. The v1 records have `currency_id` (a number, e.g. 1); the JSON:API resources have `relationships.currency` `{data: {type: currencies, id: "1"}}`. `GET /api/currencies` and `GET /api/currencies/{id}` answer the reference resource `{type: currencies, id, attributes: {iso_code, symbol}, relationships: {country}}` (404 for an unknown id), from the `currencies.json` seed (EUR = 1, USD = 2); `?include` is not simulated. A code missing from the seed gives `currency_id: null` and a null relationship. A receipt takes the currency of the documents it settles; documents in different currencies in one receipt answer 422 `INVALID_ALLOCATION`. Voiding is not simulated.

See [master data semantics](mvp-2.md), [fiscal semantics](mvp-3.md), [operations](operations.md) and [evidence inventory](contract-inventory.md).

Omitted finalize defaults to finalized; explicit 0 creates a draft.

ARENA-R1 (0.1.2): fiscal created_at and updated_at are stored as UTC instants and serialized as YYYY-MM-DD HH:mm:ss in Europe/Lisbon without offset. Date-only fiscal fields are unchanged. Nonexistent spring wall times return 400; ambiguous autumn wall times select the later instant (standard time). This is an explicit simulation convention, not independently verified provider behavior. No container TZ setting is required.
