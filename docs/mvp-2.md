# MVP 2 — Synthetic authentication and master data

All data is synthetic. Each Virtual Host owns independent collections; within a host, commercial data is scoped to the account bound to the bearer token. Two fixture accounts are supplied. The test harness must associate clients and route requests to their host; a production adapter must not be changed to add simulator headers. A test-side proxy or separate Arena instance remains necessary for unmodified adapter integration (#5).

OAuth conventions: exact fixture callback URI, code lifetime 120 seconds, one-time authorization codes, Basic authentication, access lifetime 3600 seconds, refresh lifetime 24 hours, rotation invalidates the previous session. These are simulation conventions, not confirmed provider guarantees. No external login or actual credentials. Missing authorization returns 400, invalid/expired token returns 401 with Bearer challenge. Optional HTML login and challenge-less errors can be exercised through hooks. State echo is supported. 

Master data: account-scoped CRUD subset matching declared operations, reference data shared inside each host, literal filters and pagination, customer NIF syntax (nine digits, not fiscal checksum), duplicate customer/item keys, address ownership and main_address relationship. No real fiscal data. Resource IDs are opaque synthetic strings. Service single-resource array compatibility is supported; bulk writes are not. Address main-address selection is a simulation convention. Fiscal handlers remain MVP 3. Any divergence confirmed in production is a bug.

Acceptance: exercise both accounts, two isolated hosts, token rotation, one-time codes, reference lookup, duplicate errors, address relationships, catalog patches, and paging. No provider network calls.
