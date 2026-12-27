import { describe, test } from '@std/testing/bdd'
import { expect, fn } from '@std/expect'

import * as dm from '@iroha/core/data-model'
import { HttpTransport, MainAPI, ResponseDecodeError } from './api.ts'
import { Client } from './client.ts'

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
