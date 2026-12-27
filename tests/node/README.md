# Client integration tests

The Node.js suite runs under Vitest. It covers the HTTP transport, client operations against a local Iroha peer and
codec compatibility with Kagami. After [linking Iroha](../../CONTRIBUTING.md#linking--building-iroha), run the suite
from the repository root with `deno task test:integration:node`.

## Local transport tests

These tests use ephemeral loopback servers and can run without building a peer. Install the workspace dependencies with
`deno install`, then run either command from the repository root.

```sh
# Deno tests for the native and Node WebSocket adapters
deno task test:integration:deno

# Node.js fetch and Torii API version decoding
(cd tests/node && deno task test tests/http-transport.spec.ts)
```

Both WebSocket adapters report text frames to error listeners, reject a pending read and continue to accept binary
messages. The Deno task grants the Node `ws` package access to its two optional native module settings,
`WS_NO_BUFFER_UTIL` and `WS_NO_UTF_8_VALIDATE`.

The full `deno task test` workflow also runs both suites.
