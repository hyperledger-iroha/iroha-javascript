import { assertEquals } from '@std/assert'
import { setupWebSocket } from '../../packages/client/util.ts'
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
