# TOConline Arena

Independent synthetic simulator for testing TocOnlineIntegration, powered by Virtual API 0.1.1. Not affiliated with TOConline. No real fiscal issuance, credentials or personal data.

MVP 1 loads the consumer contract in the published engine. Provider routes without handlers are contract-only defaults, not functional provider simulations. The /__arena/smoke route is explicitly synthetic, not a provider endpoint. Provider contract discovery is issue #2.

## Build and test

Requires Node 24 and Docker. No Virtual API source checkout.

```sh
npm ci --ignore-scripts
npm run build
docker build -t tocoline-arena:local .
docker run --rm -d --name tocoline-arena -p 127.0.0.1:3000:3000 -p 127.0.0.1:8080:8080 tocoline-arena:local
npm test
docker stop tocoline-arena
```

The engine image is pinned by digest. Arena SDK is a compile-time dependency, Client SDK is used by acceptance tests. The derived image contains only the compiled Arena and synthetic contract/fixtures.
