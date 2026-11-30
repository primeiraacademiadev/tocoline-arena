# Getting started — 0.1.0

Run the image using the [README](../README.md). Check GET /health on management port 3000. The examples use the default host and local HTTP only.

Default synthetic credentials:

| Account | Client ID | Client secret | Callback |
| --- | --- | --- | --- |
| company-a | synthetic-a | synthetic-secret-a | http://example.invalid/callback |
| company-b | synthetic-b | synthetic-secret-b | http://example.invalid/callback |

The callback is an exact-match placeholder, not a real site. Do not follow the authorization redirect.

Save [the standalone example](../examples/fiscal-cycle.mjs) locally, then execute with Node 22+:

```sh
node fiscal-cycle.mjs
```

No npm packages or source checkout are necessary for this example. It reads the synthetic callback from the local management listener (port 3000) and never follows the redirect. The example is restricted to the local loopback simulation listener on port 8080. It creates a synthetic customer, emits a finalized invoice of EUR 24.60, settles it in two receipts, searches the invoice by external reference and retrieves a PDF. It also validates token rotation. It writes to the Default Host and uses a random synthetic identifier; use a disposable local instance, not a shared UAT instance.

For reusable automated tests, create an isolated Virtual Host with the [Client SDK](https://github.com/primeiraacademiadev/virtual-api/blob/main/docs/sdk.md) and associate a client. See [deployment](deployment.md) for the unchanged-consumer routing approach.

The default callback, credentials and print origin are configurable. See [configuration](configuration.md).

CI executes the linked example against the built Arena image after the isolated acceptance suites.
