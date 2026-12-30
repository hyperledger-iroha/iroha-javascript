import { assertEquals, assertInstanceOf, assertRejects, assertStrictEquals, assertThrows } from '@std/assert'
import { describe, test } from '@std/testing/bdd'
import { decodeResponse, ResponseDecodeError } from './decode.ts'
import { getApiVersion, HttpTransport, jsonResponse, ResponseError } from './http.ts'

const base = new URL('https://example.org/torii/')

describe('API version', () => {
  test('requests the version relative to the configured base URL', async () => {
    for (const version of [0, 1, 255]) {
      const http = new HttpTransport(base, async (url, init) => {
        assertEquals(String(url), 'https://example.org/torii/api_version')
        assertEquals(init?.method ?? 'GET', 'GET')
        return new Response(String(version) + '\n')
      })
      assertEquals(await getApiVersion(http), version)
    }
  })

  test('rejects malformed and out-of-range versions', async () => {
    for (const body of ['', '-1', '256', '1.0', '"1"', '1beta']) {
      const http = new HttpTransport(base, async () => new Response(body))
      const error = await assertRejects(() => getApiVersion(http), ResponseDecodeError, '/api_version')
      assertInstanceOf(error.cause, TypeError)
    }
  })

  test('preserves HTTP status failures', async () => {
    const http = new HttpTransport(base, async () => new Response('Unavailable', { status: 503 }))
    await assertRejects(() => getApiVersion(http), ResponseError, '503')
  })

  test('preserves transport errors', async () => {
    const error = new Error('connection failed')
    const http = new HttpTransport(base, () => Promise.reject(error))
    assertStrictEquals(await assertRejects(() => getApiVersion(http)), error)
  })
})

describe('response decoding', () => {
  test('reports the expected type and peer compatibility hint without losing the decoder cause', () => {
    const cause = new RangeError('truncated value')
    const error = assertThrows(
      () =>
        decodeResponse('/query', 'QueryResponse', () => {
          throw cause
        }),
      ResponseDecodeError,
      'Iroha 2',
    )
    assertEquals(error.endpoint, '/query')
    assertEquals(error.expected, 'QueryResponse')
    assertStrictEquals(error.cause, cause)
  })

  test('decodes JSON and maps the result', async () => {
    assertEquals(await jsonResponse(new Response('[1]'), '/peers', (data: number[]) => data[0]), 1)
  })

  test('labels malformed JSON and conversion errors with the endpoint', async () => {
    const invalid = await assertRejects(
      () => jsonResponse(new Response('{'), '/schema', (x) => x),
      ResponseDecodeError,
      '/schema',
    )
    assertInstanceOf(invalid.cause, SyntaxError)
    const other = await assertRejects(
      () => jsonResponse(new Response('null'), '/peers', (data: string[]) => data.length),
      ResponseDecodeError,
      '/peers',
    )
    assertInstanceOf(other.cause, TypeError)
  })

  test('leaves failures while reading the response body untouched', async () => {
    const consumed = new Response('[]')
    await consumed.text()
    await assertRejects(() => jsonResponse(consumed, '/peers', (data) => data), TypeError)
  })
})
