import { ResponseDecodeError } from '../decode.ts'
import type { InitWebSocketParams, IsomorphicWebSocketAdapter } from './types.ts'

/**
 * Forward a binary message to the client, or report a non-binary frame to its
 * error listeners. Native sockets deliver ArrayBuffers and Node's ws delivers Buffers.
 */
export function handleBinaryMessage(params: InitWebSocketParams, data: unknown): void {
  if (!(data instanceof ArrayBuffer || data instanceof Uint8Array)) {
    const cause = new TypeError('Expected a binary WebSocket message')
    params.onerror(new ResponseDecodeError(params.url.pathname, 'binary WebSocket message', cause))
    return
  }
  params.onmessage({ data: new Uint8Array(data) })
}

/**
 * Implementation of {@linkcode IsomorphicWebSocketAdapter} based on the native {@link WebSocket}.
 */
const adapter: IsomorphicWebSocketAdapter = {
  initWebSocket: (params) => {
    const socket = new WebSocket(params.url)

    socket.binaryType = 'arraybuffer'
    socket.onopen = params.onopen
    socket.onclose = params.onclose
    socket.onmessage = ({ data }) => handleBinaryMessage(params, data)
    socket.onerror = params.onerror

    return {
      send: (data) => socket.send(data),
      close: (code, reason) => socket.close(code, reason),
      isClosed: () => socket.readyState === socket.CLOSED,
    }
  },
}

export default adapter
