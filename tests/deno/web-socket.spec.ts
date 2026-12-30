import { assertEquals, assertRejects } from '@std/assert'
import { deferred, setupWebSocket } from '../../packages/client/util.ts'
import { nativeWS } from '@iroha/client/web-socket'

Deno.test('native WebSocket adapter exchanges binary frames and closes', async () => {
  await using server = Deno.serve({ hostname: '127.0.0.1', port: 0, onListen() {} }, (request) => {
    if (new URL(request.url).pathname !== '/torii/events') return new Response(null, { status: 404 })
    const { socket, response } = Deno.upgradeWebSocket(request)
    socket.binaryType = 'arraybuffer'
    socket.onmessage = ({ data }) => socket.send(data)
    return response
  })

  const conn = setupWebSocket({
    adapter: nativeWS,
    baseURL: new URL(`http://127.0.0.1:${server.addr.port}/torii/`),
    endpoint: '/events',
  })
  await conn.accepted()
  try {
    const incoming = conn.ee.once('message')
    const bytes = Uint8Array.of(0, 1, 255)
    conn.send(bytes.buffer)
    assertEquals(await incoming, bytes)
  } finally {
    await conn.close()
  }
  assertEquals(conn.isClosed(), true)
})

Deno.test('a stalled WebSocket upgrade can be cancelled before the peer replies', async () => {
  const request = deferred<void>()
  const reply = deferred<Response>()
  await using server = Deno.serve({ hostname: '127.0.0.1', port: 0, onListen() {} }, () => {
    request.resolve()
    return reply.promise
  })

  const controller = new AbortController()
  const conn = setupWebSocket({
    adapter: nativeWS,
    baseURL: new URL(`http://127.0.0.1:${server.addr.port}`),
    endpoint: '/events',
  })
  const connecting = conn.accepted(controller.signal)
  // Release the upgrade even if cancellation regresses, so CI can report a failure.
  const release = () => reply.resolve(new Response(null, { status: 503 }))
  const timer = setTimeout(release, 5000)
  try {
    await request.promise
    controller.abort()
    await assertRejects(() => connecting, Error, 'Aborted')
  } finally {
    clearTimeout(timer)
    release()
  }
})
