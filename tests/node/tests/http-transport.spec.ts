import { createServer } from 'node:http'
import { once } from 'node:events'
import { expect, test } from 'vitest'
import { getApiVersion, HttpTransport } from '../../../packages/client/http.ts'
import { ResponseDecodeError } from '../../../packages/client/decode.ts'

test('Node fetch decodes the version through a Torii proxy path', async () => {
  let body = '1'
  const server = createServer((request, response) => {
    if (request.method !== 'GET' || request.url !== '/torii/api_version') {
      response.writeHead(404).end()
      return
    }
    response.writeHead(200, { 'Content-Type': 'text/plain' }).end(body)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Expected TCP server address')
    const http = new HttpTransport(new URL(`http://127.0.0.1:${address.port}/torii/`))
    await expect(getApiVersion(http)).resolves.toBe(1)
    body = 'unknown'
    await expect(getApiVersion(http)).rejects.toBeInstanceOf(ResponseDecodeError)
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve()))
  }
})
