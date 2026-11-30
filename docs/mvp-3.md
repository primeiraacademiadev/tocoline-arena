# MVP 3 — Fiscal simulation

No real fiscal documents or provider network requests. Fiscal data is scoped to the authenticated account inside the Virtual Host database. The 10 remaining contract operations are bound to fiscal handlers.

Simulation conventions: invoice numbers use SYN series; finalize=1 produces a finalized document, omitted/0 is draft. FR has zero pending balance. Amounts are rounded to cents per line; explicit VAT rate wins, otherwise mainland sample rates NOR/INT/RED/ISE are used. No certified fiscal calculation, discount engine, accounting rules, real series or AT communication. Customer ID must exist in the account; inline customer details can be accepted without creating a customer. External reference is searchable, not unique or idempotent. Receipt allocations must be positive cent amounts and refer to finalized invoices belonging to the same customer; all allocations are checked before mutation, including duplicate lines. Storage failure triggers best-effort rollback; no engine transaction guarantee is claimed.

Search: exact bracketed scalar filters, pagination and restricted date/created_at/updated_at expressions with AND, comparisons and quoted date values; unsupported expressions return 400 to exercise consumer degradation. No SQL execution. Receipt NIF search uses customer_id, not invented external_reference support.

Printing: account-authorized link, opaque host-local token valid five minutes, unauthenticated binary PDF labelled SYNTHETIC - NOT A FISCAL DOCUMENT. URL uses the trusted host-local print_config origin (default loopback HTTP for local testing; non-loopback origins must use HTTPS). It never trusts the request Host header. The test harness must configure its accessible origin and route downloads to the same Virtual Host. No real signed URL or document-specific layout. Consumer integration and routing remain MVP 4.

Provider fidelity remains V3, based on legitimate production observations. These conventions are not claims about provider behavior.
