# Client integration tests

The Node.js suite runs under Vitest. It covers the HTTP transport, client operations against a local Iroha peer and
codec compatibility with Kagami. After [linking Iroha](../../CONTRIBUTING.md#linking--building-iroha), run the suite
from the repository root with `deno task test:integration:node`.

## Local transport tests

These tests use ephemeral loopback servers and can run without building a peer. Install the workspace dependencies with
`deno install`, then run either command from the repository root.

```sh
# Deno's native WebSocket adapter
deno task test:integration:deno

# Node.js fetch and Torii API version decoding
(cd tests/node && deno task test tests/http-transport.spec.ts)
```

The full `deno task test` workflow also runs both tests.
