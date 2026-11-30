# Development and release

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

CI validates OpenAPI, synthetic schema fixtures, runtime and all HTTP acceptance suites. Push an immutable version tag matching package.json and arena/manifest.json after merge; the release workflow publishes the tested image. See [integration gate](mvp-4.md).