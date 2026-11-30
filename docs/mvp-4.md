# MVP 4 — Consumer integration acceptance

## Publication
Release v0.1.0 is the first standalone Arena image. The tag workflow validates the contract and runs the existing independent HTTP acceptance suite against the image, then publishes that exact image to GHCR with package-write permission only in the publishing job. No latest tag or overwrite. Published digest: sha256:aee71724947a0522a50299671dc4426eebd938d88fd164c076bd67e9e2797f20. Verify anonymous pull before integration. See [deployment](deployment.md) for a permanent UAT instance.

## Routing
First run the unchanged consumer against the default host of an isolated Arena container (no custom header required). Set OAuth base to the simulation origin plus /oauth and API base to the origin, using fixture account synthetic-a. Configure print_config origin to the consumer-accessible endpoint. For parallel host testing, use test-side reverse proxies (one listener per host/client association) injecting virtual-client on all simulated requests including PDF downloads; configure distinct host-local print origins. Do not send simulator headers from production code. Keep management port private. HTTP is loopback only for printing; other origins require TLS.

## Acceptance matrix
- Actual consumer process, pinned source revision or published image; no live provider traffic.
- Authorization code and refresh, customer and address lookup/create/update, product/service lookup/create/update.
- Invoice and receipt creation, lookup by NIF/document number/external invoice reference, temporal searches, pagination, partial/multiple settlement, PDF.
- Two parallel isolated hosts and two accounts; verify state independently through Client SDK.
- Inject pre-handler 503 and latency, 401 with/without Bearer challenge, post-handler ambiguous write outcome and reconcile by external reference. No retries that duplicate writes.
- Document differences, reproduce with sanitized regression fixtures, classify Arena bugs versus general Virtual API bugs. V3 production observations are not a gate.
- Record consumer revision, Arena digest, exact commands, assertions and results; no claim of integrated acceptance based solely on HTTP fixtures.

Consumer repository access or an executable image is required to perform the actual consumer gate. Do not copy private source into this public repository.
