# Instance configuration

The image selects /arena; manifest.json refers to database/. Each database/*.json file is an array of JSON objects. The engine loads them at startup. Overrides are configuration of the consumer instance, not a fork of the Arena.

| File | Seed row model / purpose |
| --- | --- |
| accounts.json | id, client_id, client_secret, redirect_uri; all strings, unique account and client IDs |
| print_config.json | id: default, origin: absolute origin only |
| customers.json | id, account, attributes (tax_registration_number, business_name, etc.), optional relationships |
| addresses.json | id, account, attributes (addressable_id, addressable_type, address_detail, country_id, etc.) |
| products.json / services.json | id, account, attributes (type, item_code, item_description, sales_price, tax_code, etc.) |
| countries.json | id, attributes (iso_alpha_2, name) |
| tax_exemption_reasons.json | id, attributes (code, description) |
| currencies.json | id (numeric string), attributes (iso_code, symbol), relationships.country; reference data, not persisted |
| invoices.json / receipts.json | fiscal runtime rows; prefer creating through simulated API |
| codes.json / sessions.json / print_tickets.json | ephemeral authentication/printing internals; start empty |
| markers.json | synthetic smoke test; start empty |

IDs referenced by master data should be consistent strings; account must equal an existing accounts.id. Reference collections are shared inside each Virtual Host. Preseeding bypasses business handlers and does not validate referential integrity. See src/master.mts for the authoritative stored shape and the [contract](../contracts/toconline.openapi.json) for wire payloads.

Example accounts.json:

```json
[{"id":"uat-company","client_id":"synthetic-uat","client_secret":"synthetic-uat-secret","redirect_uri":"https://consumer.example.invalid/callback"}]
```

Example customers.json:

```json
[{"id":"customer-1","account":"uat-company","attributes":{"tax_registration_number":"000000001","business_name":"Synthetic customer"}}]
```

Example print_config.json:

```json
[{"id":"default","origin":"https://arena.example.invalid"}]
```

Replace example.invalid addresses with the test environment's actual addresses. The callback must match exactly; authorization returns a code in Location without contacting the callback. Print origin must be reachable by the consumer, have no userinfo, path beyond /, query or fragment. Only localhost, 127.0.0.1 and ::1 allow HTTP; all other origins require HTTPS. The Arena does not terminate TLS itself.

Use individual read-only file mounts. Do not mount a partial replacement of the entire database directory. Restart after changing seeds. Runtime CRUD via management changes memory only; new hosts clone original startup seeds, not current Default Host mutations. Database reset and host reset have different semantics. See [operations](operations.md) and [deployment](deployment.md).
