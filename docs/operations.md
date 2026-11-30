# Operations and troubleshooting

Management uses port 3000. See [Virtual API management SDK](https://github.com/primeiraacademiadev/virtual-api/blob/main/docs/sdk.md) and [hooks](https://github.com/primeiraacademiadev/virtual-api/blob/main/docs/hooks.md).

Inspect health, endpoints and database capacity:

```sh
curl http://127.0.0.1:3000/health
curl http://127.0.0.1:3000/endpoints
curl http://127.0.0.1:3000/virtual-hosts/default/database/@info
```

Example one-shot 503 on invoice creation (run only in a disposable instance or coordinated test window):

```sh
curl -X POST http://127.0.0.1:3000/hooks -H 'Content-Type: application/json' \
  -d '{"virtualHost":"default","phase":"BEFORE","operationId":"createInvoice","remainingMatches":1,"action":{"type":"ERROR","status":503}}'
```

For latency use DELAY with delayMs; for an ambiguous write use AFTER DROP, which does not roll back the write. Use BEFORE RESPONSE with 401 and an explicit WWW-Authenticate: Bearer header to test safe retry; omit the challenge for the alternative case. Inspect the journal and search by invoice external reference before retrying ambiguous writes. Rules are host-scoped, one rule per phase. Remove unused rules by ID.

Database-only reset restores the host's creation baseline and retains hooks and associations. Host reset restores startup seeds, removes scoped hooks/interceptions and cancels active requests. Both can invalidate consumer tokens and provider IDs. Coordinate with all consumers of Default Host; never reset a shared environment casually.

| Symptom | Diagnosis |
| --- | --- |
| OAuth 400 invalid_request | Exact client ID, callback, response_type=code and scope=commercial |
| OAuth invalid_grant | Expired/used code, old refresh token or reset |
| Missing authorization 400 / invalid token 401 | Use token from the correct account and host; reauthorize after reset |
| Customer 400 JA000 / duplicate 403 JA002 | Nine-digit synthetic NIF / duplicate key within account |
| 404 JA015 | Resource absent or belongs to another account/host |
| Fiscal 422 | Invalid dates, amounts, customer, allocation or insufficient pending balance |
| PDF 400 INVALID_PRINT_ORIGIN | Check trusted print_config origin and HTTPS policy |
| PDF 404 | Expired token or download routed to wrong host |
| 409 / 410 | Missing/stale virtual-client association |
| Data unexpectedly missing | Pod restarted, reset or incorrect host/account |

The simulator is not fiscal certification. No real provider calls. Sanitize all issue reports.
