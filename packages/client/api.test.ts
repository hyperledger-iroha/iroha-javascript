import { describe, test } from '@std/testing/bdd'
import { expect, fn } from '@std/expect'

import * as dm from '@iroha/core/data-model'
import { HttpTransport, MainAPI, ResponseDecodeError } from './api.ts'
import type { EventsEmitteryMap } from './api-ws.ts'
import { Client } from './client.ts'
import { Emitter } from './emitter.ts'
import { deferred } from './util.ts'

describe('HTTP Transport', () => {
  test('when fetch is used, its "this" is undefined', async () => {
    let capturedThis: unknown
    const mock = fn(async function () {
      // @ts-expect-error it's any and it's fine
      capturedThis = this
      return { text: async () => 'Healthy', status: 200 }
    }) as typeof fetch

    const api = new MainAPI(new HttpTransport(new URL('http://localhost'), mock))
    const result = await api.health()

    expect(result).toEqual({ kind: 'healthy' })
    expect(capturedThis).toBeUndefined()
  })

  test('reports a malformed SCALE status response', async () => {
    const api = new MainAPI(new HttpTransport(new URL('http://localhost'), async () => new Response(new Uint8Array())))
    await expect(api.telemetry.status()).rejects.toThrow(ResponseDecodeError)
  })

  test('reports a malformed JSON peer list', async () => {
    const api = new MainAPI(new HttpTransport(new URL('http://localhost'), async () => new Response('{}')))
    await expect(api.peers()).rejects.toThrow(ResponseDecodeError)
  })
})

test('aborting verification during connection closes the socket and prevents submission', async () => {
  const keys = dm.KeyPair.random()
  const controller = new AbortController()
  let requests = 0
  let closes = 0
  const client = new Client({
    authority: new dm.AccountId(keys.publicKey(), new dm.Name('wonderland')),
    authorityPrivateKey: keys.privateKey(),
    chain: '00000000-0000-0000-0000-000000000000',
    toriiBaseURL: new URL('http://example.org'),
    fetch: () => {
      requests++
      return Promise.resolve(new Response())
    },
    ws: {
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
  const tx = client.transaction(dm.Executable.Instructions([]))
  const pending = tx.submit({ verify: true, verifyAbort: controller.signal })
  controller.abort()
  await expect(pending).rejects.toThrow('Aborted')
  expect(closes).toBe(1)
  expect(requests).toBe(0)
})

describe('cancelling verification after the stream opens', () => {
  function submission() {
    const keys = dm.KeyPair.random()
    const client = new Client({
      authority: new dm.AccountId(keys.publicKey(), new dm.Name('wonderland')),
      authorityPrivateKey: keys.privateKey(),
      chain: '00000000-0000-0000-0000-000000000000',
      toriiBaseURL: new URL('http://example.org'),
    })
    const ee = new Emitter<EventsEmitteryMap>()
    const posted = deferred<void>()
    const response = deferred<void>()
    const stopping = deferred<void>()
    const closeFrame = deferred<void>()
    let closes = 0
    const stop = () => {
      closes++
      stopping.resolve()
      return closeFrame.promise
    }
    client.events = async () => ({ ee, stop, isClosed: () => false })
    client.api.transaction = () => {
      posted.resolve()
      return response.promise
    }
    const controller = new AbortController()
    const tx = client.transaction(dm.Executable.Instructions([]))
    const pending = tx.submit({ verify: true, verifyAbort: controller.signal })
    const approve = () =>
      ee.emit(
        'event',
        dm.EventBox.Pipeline.Transaction({
          hash: tx.hash,
          blockHeight: null,
          status: dm.TransactionStatus.Approved,
        }),
      )
    return { ee, posted, response, stopping, closes: () => closes, closeFrame, controller, pending, approve }
  }

  test('an absent close frame does not block cancellation', async () => {
    const tx = submission()
    await tx.posted.promise
    tx.response.resolve()
    tx.controller.abort()
    await expect(tx.pending).rejects.toThrow('Aborted')
    expect(tx.closes()).toBe(1)
    expect(tx.ee.listenerCount()).toBe(0)
  })

  test('approval before the HTTP response still allows cancellation', async () => {
    const tx = submission()
    await tx.posted.promise
    await tx.approve()
    tx.closeFrame.resolve()
    tx.controller.abort()
    await expect(tx.pending).rejects.toThrow('Aborted')
    tx.response.reject(new Error('late HTTP failure'))
    expect(tx.closes()).toBe(1)
    expect(tx.ee.listenerCount()).toBe(0)
  })

  test('abort during shutdown preserves a known submission failure', async () => {
    const tx = submission()
    await tx.posted.promise
    tx.response.reject(new Error('submission failed'))
    await tx.stopping.promise
    tx.controller.abort()
    await expect(tx.pending).rejects.toThrow('submission failed')
    expect(tx.ee.listenerCount()).toBe(0)
  })
})
