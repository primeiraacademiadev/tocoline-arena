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

Pagination uses page[number] and page[size] (default 100, max 1000); links.next is relative or null. Fiscal temporal expressions accept date, created_at and updated_at, optionally qualified by documents/receipts, quoted date values, optional ::date casts (Europe/Lisbon calendar days on fields), and comparisons joined by AND (up to four clauses, 2048 characters). Unsupported expressions return 400. External reference is searchable on invoices, not a uniqueness constraint. Receipt lookup by NIF uses customer resolution.

See [master data semantics](mvp-2.md), [fiscal semantics](mvp-3.md), [operations](operations.md) and [evidence inventory](contract-inventory.md).

Omitted finalize defaults to finalized; explicit 0 creates a draft.

ARENA-R1 (0.1.2): fiscal created_at and updated_at are stored as UTC instants and serialized as YYYY-MM-DD HH:mm:ss in Europe/Lisbon without offset. Date-only fiscal fields are unchanged. Nonexistent spring wall times return 400; ambiguous autumn wall times select the later instant (standard time). This is an explicit simulation convention, not independently verified provider behavior. No container TZ setting is required.
