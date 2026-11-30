# Deployment in a trusted test environment

Use the published image pinned to its digest. The image runs as node. No source clone or image rebuild is needed. Keep instance-specific configuration in the consumer's infrastructure repository.

## Kubernetes

Use one replica and Recreate (or equivalent single-active-instance lifecycle). Simulation state and host associations are process-local, not replicated. Use an internal ClusterIP and appropriate network policies. Restrict management port 3000 to test operators; port 8080 serves simulated provider traffic. For printing outside loopback, configure an internal TLS reverse proxy/ingress with a consumer-trusted certificate. Do not expose management through that provider ingress.

Example Deployment spec fragment (not a complete manifest):

```yaml
replicas: 1
strategy:
  type: Recreate
template:
  spec:
    containers:
      - name: tocoline-arena
        image: ghcr.io/primeiraacademiadev/tocoline-arena:0.1.0@sha256:aee71724947a0522a50299671dc4426eebd938d88fd164c076bd67e9e2797f20
        ports:
          - name: simulation
            containerPort: 8080
          - name: management
            containerPort: 3000
        readinessProbe:
          httpGet:
            path: /health
            port: management
        volumeMounts:
          - name: accounts
            mountPath: /arena/database/accounts.json
            subPath: accounts.json
            readOnly: true
          - name: settings
            mountPath: /arena/database/print_config.json
            subPath: print_config.json
            readOnly: true
    volumes:
      - name: accounts
        secret:
          secretName: arena-synthetic-accounts
      - name: settings
        configMap:
          name: arena-settings
```

Create the referenced Secret and ConfigMap with the corresponding keys using [configuration](configuration.md). Use synthetic credentials exclusively. Ensure mounted files are readable by node. subPath updates require a rollout. Choose resources using measured workload and [engine limits](https://github.com/primeiraacademiadev/virtual-api/blob/main/docs/configuration.md). Verify anonymous registry pull before deployment or configure approved pull credentials.

## Consumer connection

Set the OAuth base to the accessible origin plus /oauth and commercial API base to the origin. Use synthetic account credentials and matching callback. Set print_config origin to the accessible TLS origin. The actual consumer must trust that TLS certificate. Block real-provider egress in UAT using infrastructure controls where feasible.

Default Host requires no simulator header. For independent parallel tests, use distinct Arena instances or test-side reverse proxies injecting an associated virtual-client on all requests including PDF downloads. Each proxy needs a reachable host-specific print origin. Keep production consumer code free of simulator-specific changes.

Restart destroys simulated documents and sessions. Coordinate the reset of consumer provider IDs, OAuth tokens and reconciliation records; re-bootstrap before exercising tests. This is a permanent deployment, not durable fiscal storage. See [operations](operations.md).
