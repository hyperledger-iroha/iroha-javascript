import type { CloseEvent, Event as WsEvent, IsomorphicWebSocketAdapter, SendData } from './web-socket/types.ts'
// import type { Debugger } from 'debug'
import { Emitter } from './emitter.ts'

export function transformProtocolInUrlFromHttpToWs(url: URL): URL {
  const { protocol } = url
  if (protocol === 'ws:' || protocol === 'wss:') return url
  if (protocol === 'http:') {
    const val = new URL(url)
    val.protocol = 'ws:'
    return val
  }
  if (protocol === 'https:') {
    const val = new URL(url)
    val.protocol = 'wss:'
    return val
  }

  throw new TypeError(`Expected protocol of ${url} to be on of: ws, wss, http, https`)
}

export function urlJoinPath(url: URL, path: string): URL {
  const val = new URL(url)
  if (val.pathname.endsWith('/') && path.startsWith('/')) val.pathname += path.slice(1)
  else val.pathname += path
  return val
}

export interface SocketEmitMapBase {
  open: WsEvent
  close: CloseEvent
  error: WsEvent
  message: ArrayBufferView
}

export function setupWebSocket<EmitMap extends SocketEmitMapBase>(params: {
  baseURL: URL
  endpoint: string
  // parentDebugger: Debugger
  adapter: IsomorphicWebSocketAdapter
}): {
  ee: Emitter<EmitMap>
  isClosed: () => boolean
  send: (data: SendData) => void
  close: () => Promise<void>
  accepted: (signal?: AbortSignal) => Promise<void>
} {
  // const debug = params.parentDebugger.extend('websocket')
  const url = urlJoinPath(transformProtocolInUrlFromHttpToWs(params.baseURL), params.endpoint)
  const ee = new Emitter<EmitMap>()

  const onceOpened = ee.once('open')
  const onceClosed = ee.once('close')

  // debug('opening connection to %o', url)

  const { isClosed, send, close } = params.adapter.initWebSocket({
    url,
    onopen: (e) => {
      // debug('connection opened')
      ee.emit('open', e)
    },
    onclose: (e) => {
      // debug('connection closed; code: %o, reason: %o, was clean: %o', e.code, e.reason, e.wasClean)
      ee.emit('close', e)
    },
    onerror: (e) => {
      // debug('connection error %o', e)
      ee.emit('error', e)
    },
    onmessage: ({ data }) => {
      // debug('message', data)
      ee.emit('message', data)
    },
  })

  async function closeAsync() {
    if (isClosed()) return
    // debug('closing connection...')
    close()
    await onceClosed
  }

  async function accepted(signal?: AbortSignal) {
    const handshake = deferred<void>()
    const onAbort = () => handshake.reject(new Error('Aborted'))
    signal?.addEventListener('abort', onAbort)
    try {
      if (signal?.aborted) onAbort()
      onceOpened.then(() => handshake.resolve())
      onceClosed.then(() => handshake.reject(new Error('Handshake acquiring failed - connection closed')))
      await handshake.promise
    } catch (error) {
      onceOpened.off()
      onceClosed.off()
      // A stalled handshake may never receive a close frame. Initiate shutdown
      // without waiting for a peer response before reporting cancellation.
      if (signal?.aborted && !isClosed()) close()
      throw error
    } finally {
      signal?.removeEventListener('abort', onAbort)
    }
  }

  return { isClosed, send, close: closeAsync, ee, accepted }
}

// Browser clients can run on engines without Promise.withResolvers.
// The Promise constructor calls its executor synchronously.
export function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve
    reject = onReject
  })
  return { promise, resolve, reject }
}

// Install listeners before requesting the next block, and release all three
// when any one of them fires. Streams can remain open for many blocks.
export async function* lazyBlocks<T>(
  ee: Emitter<SocketEmitMapBase & { block: T }>,
  isClosed: () => boolean,
  sendNext: () => void,
): AsyncGenerator<T> {
  while (!isClosed()) {
    const next = deferred<IteratorResult<T, void>>()
    const offBlock = ee.on('block', (value) => next.resolve({ done: false, value }))
    const offClose = ee.on('close', () => next.resolve({ done: true, value: undefined }))
    const offError = ee.on('error', next.reject)
    let result: IteratorResult<T, void>
    try {
      sendNext()
      result = await next.promise
    } finally {
      offBlock()
      offClose()
      offError()
    }
    if (result.done) return
    yield result.value
  }
}
