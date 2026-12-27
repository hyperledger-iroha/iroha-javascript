import { assertEquals, assertInstanceOf, assertRejects } from '@std/assert'
import { nativeWS } from '@iroha/client/web-socket'
import nodeWS from '@iroha/client-web-socket-node'
import { ResponseDecodeError } from '../../packages/client/decode.ts'
import { deferred, lazyBlocks, setupWebSocket, type SocketEmitMapBase } from '../../packages/client/util.ts'

for (const [runtime, adapter] of Object.entries({ native: nativeWS, node: nodeWS })) {
  Deno.test(`${runtime} WebSocket rejects a pending block read on text and still delivers binary messages`, async () => {
    await using server = Deno.serve({ hostname: '127.0.0.1', port: 0, onListen() {} }, (request) => {
      const { socket, response } = Deno.upgradeWebSocket(request)
      let first = true
      socket.onmessage = () => {
        socket.send(first ? 'unexpected text' : Uint8Array.of(1, 2, 3))
        first = false
      }
      return response
    })

    const conn = setupWebSocket<SocketEmitMapBase & { block: number }>({
      adapter,
      baseURL: new URL(`http://127.0.0.1:${server.addr.port}/torii/`),
      endpoint: '/block/stream',
    })
    const request = () => conn.send(Uint8Array.of(0).buffer)
    // A broken adapter can leave both the read and shutdown waiting forever.
    const timeout = deferred<never>()
    const timer = setTimeout(() => timeout.reject(new Error('WebSocket test timed out')), 5000)
    const bounded = <T>(promise: Promise<T>) => Promise.race([promise, timeout.promise])
    try {
      await bounded(conn.accepted())
      const stream = lazyBlocks(conn.ee, conn.isClosed, request)
      const error = await assertRejects(() => bounded(stream.next()), ResponseDecodeError, '/torii/block/stream')
      assertInstanceOf(error.cause, TypeError)
      assertEquals(conn.ee.listenerCount('error'), 0)
      const message = conn.ee.once('message')
      request()
      assertEquals(await bounded(message), Uint8Array.of(1, 2, 3))
    } finally {
      try {
        await bounded(conn.close())
      } finally {
        clearTimeout(timer)
      }
    }
  })
}
