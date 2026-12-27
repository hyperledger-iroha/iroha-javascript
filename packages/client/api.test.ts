import { describe, test } from '@std/testing/bdd'
import { expect, fn } from '@std/expect'

import { HttpTransport, MainAPI, ResponseDecodeError } from './api.ts'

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
