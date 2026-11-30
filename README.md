# TOConline Arena

Independent synthetic simulator of the TOConline provider API, powered by Virtual API 0.1.1. All 30 operations of the consumer-derived contract have synthetic handlers. Not affiliated with TOConline; not certified fiscal software. Never use real credentials, personal data or fiscal issuance.

## Quick start

The command below references the published 0.1.0 image. The 0.1.1 corrective release is prepared in source; update the pinned digest after publication.

```sh
docker run --rm --name tocoline-arena -p 127.0.0.1:3000:3000 -p 127.0.0.1:8080:8080 ghcr.io/primeiraacademiadev/tocoline-arena:0.1.0@sha256:aee71724947a0522a50299671dc4426eebd938d88fd164c076bd67e9e2797f20
```

Management and console: http://127.0.0.1:3000. Provider simulation: http://127.0.0.1:8080. OAuth base: http://127.0.0.1:8080/oauth.

The image includes two synthetic accounts. See [Getting started](docs/getting-started.md) for a complete OAuth, invoice, receipt and PDF example.

## Documentation

| Goal | Guide |
| --- | --- |
| First simulated fiscal workflow | [Getting started](docs/getting-started.md) |
| Customize accounts, seeds and print origin | [Configuration](docs/configuration.md) |
| Deploy a permanent test instance | [Deployment](docs/deployment.md) |
| Explore operations and semantics | [API reference](docs/api-reference.md) |
| Reset data, simulate faults and diagnose problems | [Operations](docs/operations.md) |
| Understand evidence and limitations | [Contract inventory](docs/contract-inventory.md), [OAuth/master data](docs/mvp-2.md), [Fiscal conventions](docs/mvp-3.md) |
| Develop, test and release | [Development](docs/development.md), [Integration acceptance](docs/mvp-4.md), [Changelog](CHANGELOG.md) |

The contract is [OpenAPI JSON](contracts/toconline.openapi.json). Runtime adds the synthetic /__arena/smoke route. Independent HTTP acceptance has passed; actual consumer integration is tracked in issue #5.

The simulator is ephemeral and intended for trusted test environments. Keep both listeners private. Virtual Hosts are logical isolation, not an authorization boundary. No general licensing grant is asserted by this README; see the [Virtual API licensing policy](https://github.com/primeiraacademiadev/virtual-api/blob/main/docs/adr/0008-licensing.md).
