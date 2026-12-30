/**
 * Client WebSocket adapter for Node.js (and Bun). Wrapper over the [`npm:ws`](https://www.npmjs.com/package/ws).
 *
 * @example Use with `Client`
 *
 * ```ts
 * import ws from '@iroha/client-web-socket-node'
 * import { Client, type CreateClientParams } from '@iroha/client'
 *
 * function createClient(params: CreateClientParams) {
 *   const client = new Client({
 *      ...params,
 *
 *      // provide WebSocket adapter here
 *      ws,
 *   })
 * }
 * ```
 *
 * @example Use with `WebSocketAPI`
 *
 * ```ts
 * import ws from '@iroha/client-web-socket-node'
 * import { WebSocketAPI } from '@iroha/client'
 *
 * new WebSocketAPI(new URL('http://localhost:8080'), ws)
 * ```
 *
 * @module
 */

import { handleBinaryMessage, type IsomorphicWebSocketAdapter } from '@iroha/client/web-socket'
import WebSocket from 'ws'

/**
 * The WebSocket adapter.
 */
const adapter: IsomorphicWebSocketAdapter = {
  initWebSocket: (params) => {
    const socket = new WebSocket(params.url)

    socket.onopen = params.onopen
    socket.onclose = params.onclose
    socket.onmessage = ({ data }: { data: unknown }) => handleBinaryMessage(params, data)
    socket.onerror = params.onerror

    return {
      isClosed: () => socket.readyState === socket.CLOSED,
      send: (data) => socket.send(data),
      close: (code, reason) => socket.close(code, reason),
    }
  },
}

export default adapter
