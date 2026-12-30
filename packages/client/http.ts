import { decodeResponse } from './decode.ts'
import { ENDPOINT_API_VERSION } from './const.ts'
import { urlJoinPath } from './util.ts'

export type Fetch = typeof fetch

export class ResponseError extends Error {
  public static async assertStatus(response: Response, status: number) {
    if (response.status !== status) {
      let message = 'got an error response'
      if (/text\/plain/.test(response.headers.get('content-type') ?? '')) {
        message = await response.text()
      }
      throw new ResponseError(response, message)
    }
  }

  public constructor(response: Response, message: string) {
    super(`${response.status} (${response.statusText}): ${message}`)
  }
}

/**
 * Adapter for HTTP requests made by various methods.
 */
export class HttpTransport {
  public readonly toriiBaseURL: URL
  private readonly fetch: Fetch

  /**
   * @param toriiBaseURL URL of Torii (Iroha API Gateway)
   * @param fetch `fetch` implementation for environments where it is not available natively.
   * For example, you might need to use `node-fetch` or `undici` in older versions of Node.js.
   */
  public constructor(toriiBaseURL: URL, fetch?: Fetch) {
    this.toriiBaseURL = toriiBaseURL
    this.fetch = fetch ?? globalThis.fetch
  }

  public getFetch(): Fetch {
    // this is needed to avoid an issue when `Window.fetch` is called with `this` object not being `Window`
    return this.fetch
  }
}

export async function jsonResponse<T, U>(response: Response, endpoint: string, map: (raw: T) => U): Promise<U> {
  const text = await response.text()
  return decodeResponse(endpoint, 'JSON response', () => map(JSON.parse(text)))
}

export async function getApiVersion(http: HttpTransport): Promise<number> {
  const response = await http.getFetch()(urlJoinPath(http.toriiBaseURL, ENDPOINT_API_VERSION))
  await ResponseError.assertStatus(response, 200)
  const text = (await response.text()).trim()
  return decodeResponse(ENDPOINT_API_VERSION, 'API version', () => {
    // Torii formats the latest signed block's u8 version as decimal text.
    if (!/^(0|[1-9]\d{0,2})$/.test(text) || Number(text) > 255) {
      throw new TypeError('Expected an unsigned byte in decimal form')
    }
    return Number(text)
  })
}
