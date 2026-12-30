import { assertEquals, assertRejects, assertStrictEquals, assertThrows } from '@std/assert'
import { describe, test } from '@std/testing/bdd'
import { ResponseDecodeError, socketDecoder } from './decode.ts'
import { Emitter } from './emitter.ts'
import { deferred, lazyBlocks, setupWebSocket, type SocketEmitMapBase } from './util.ts'

const closed = { code: 1000, reason: '', wasClean: true }

test('a pending confirmation can complete without a value or reject with the original error', async () => {
  const approved = deferred<void>()
  approved.resolve()
  assertEquals(await approved.promise, undefined)

  const rejected = deferred<void>()
  const cause = new Error('rejected')
  rejected.reject(cause)
  assertStrictEquals(await assertRejects(() => rejected.promise), cause)
})

describe('block stream', () => {
  test('can request a block in browsers without Promise.withResolvers', async () => {
    const ee = new Emitter<SocketEmitMapBase & { block: number }>()
    const stream = lazyBlocks(ee, () => false, () => ee.emit('block', 1))
    const original = Object.getOwnPropertyDescriptor(Promise, 'withResolvers')
    let pending: Promise<IteratorResult<number>>
    try {
      Reflect.deleteProperty(Promise, 'withResolvers')
      pending = stream.next()
    } finally {
      if (original) Object.defineProperty(Promise, 'withResolvers', original)
    }
    assertEquals(await pending, { done: false, value: 1 })
    assertEquals(ee.listenerCount(), 0)
  })

  test('installs listeners before sending and removes all of them after each block', async () => {
    const ee = new Emitter<SocketEmitMapBase & { block: number }>()
    let count = 0
    let isClosed = false
    const stream = lazyBlocks(ee, () => isClosed, () => {
      assertEquals(ee.listenerCount('block'), 1)
      assertEquals(ee.listenerCount('close'), 1)
      assertEquals(ee.listenerCount('error'), 1)
      ee.emit('block', ++count)
    })
    for (const value of [1, 2, 3]) {
      assertEquals(await stream.next(), { done: false, value })
      assertEquals(ee.listenerCount(), 0)
    }
    isClosed = true
    assertEquals(await stream.next(), { done: true, value: undefined })
    assertEquals(count, 3)
  })

  test('stops on close and releases the pending block listener', async () => {
    const ee = new Emitter<SocketEmitMapBase & { block: number }>()
    const stream = lazyBlocks(ee, () => false, () => ee.emit('close', closed))
    assertEquals(await stream.next(), { done: true, value: undefined })
    assertEquals(ee.listenerCount(), 0)
  })

  test('rejects a pending read with the original decoder failure as the cause', async () => {
    const ee = new Emitter<SocketEmitMapBase & { block: number }>()
    const cause = new TypeError('unexpected message')
    const handle = socketDecoder(
      '/block/stream',
      'BlockStreamMessage',
      () => {
        throw cause
      },
      (block) => ee.emit('block', block),
      (error) => ee.emit('error', error),
    )
    const stream = lazyBlocks(ee, () => false, () => handle(new Uint8Array()))
    const failure = await assertRejects(() => stream.next(), ResponseDecodeError, '/block/stream')
    assertStrictEquals(failure.cause, cause)
    assertEquals(ee.listenerCount(), 0)
  })

  test('removes listeners on send failure', async () => {
    const ee = new Emitter<SocketEmitMapBase & { block: number }>()
    const stream = lazyBlocks(ee, () => false, () => {
      throw new Error('send failed')
    })
    await assertRejects(() => stream.next(), Error, 'send failed')
    assertEquals(ee.listenerCount(), 0)
  })
})

test('a synchronous close notification resolves stop', async () => {
  const socket = setupWebSocket({
    baseURL: new URL('http://example.org'),
    endpoint: '/events',
    adapter: {
      initWebSocket({ onopen, onclose }) {
        onopen({ type: 'open' })
        return { send() {}, isClosed: () => false, close: () => onclose(closed) }
      },
    },
  })
  await socket.accepted()
  await socket.close()
})

test('socket decoding does not mislabel downstream listener errors', () => {
  const failure = new Error('listener failed')
  const handle = socketDecoder('/events', 'EventBox', (raw) => raw.byteLength, (value) => {
    assertEquals(value, 2)
    throw failure
  }, (error) => {
    throw error
  })
  assertStrictEquals(assertThrows(() => handle(new Uint8Array(2))), failure)
})

test('aborting a stalled handshake releases its listeners without waiting for a close frame', async () => {
  const controller = new AbortController()
  let closes = 0
  const socket = setupWebSocket({
    baseURL: new URL('http://example.org'),
    endpoint: '/events',
    adapter: {
      initWebSocket() {
        return {
          send() {},
          isClosed: () => false,
          close: () => {
            closes++
          },
        }
      },
    },
  })
  const pending = socket.accepted(controller.signal)
  controller.abort()
  await assertRejects(() => pending, Error, 'Aborted')
  assertEquals(closes, 1)
  assertEquals(socket.ee.listenerCount(), 0)
})

test('aborting after the handshake does not stop an established subscription', async () => {
  const controller = new AbortController()
  let closes = 0
  const socket = setupWebSocket({
    baseURL: new URL('http://example.org'),
    endpoint: '/events',
    adapter: {
      initWebSocket({ onopen, onclose }) {
        onopen({ type: 'open' })
        return {
          send() {},
          isClosed: () => false,
          close: () => {
            closes++
            onclose(closed)
          },
        }
      },
    },
  })
  await socket.accepted(controller.signal)
  controller.abort()
  assertEquals(closes, 0)
  await socket.close()
  assertEquals(closes, 1)
  assertEquals(socket.ee.listenerCount(), 0)
})
