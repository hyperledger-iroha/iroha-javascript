/**
 * A Torii response could not be decoded using this SDK's data model.
 * The original decoder error is available as `cause`.
 */
export class ResponseDecodeError extends Error {
  /** Allows consumers to handle decoding failures on the WebSocket error channel. */
  public readonly type: 'error' = 'error'

  public constructor(public readonly endpoint: string, public readonly expected: string, cause: unknown) {
    super(
      `Could not decode ${expected} from ${endpoint}. Check that the peer uses the same Iroha 2 data model as this SDK (884f870a). ` +
        'See https://jsr.io/@iroha/core#iroha-compatibility.',
      { cause },
    )
    this.name = 'ResponseDecodeError'
  }
}

// Keep request, HTTP status and body transport failures outside this boundary.
export function decodeResponse<T>(endpoint: string, expected: string, decode: () => T): T {
  try {
    return decode()
  } catch (cause) {
    throw new ResponseDecodeError(endpoint, expected, cause)
  }
}

// Socket handlers run after the request has returned. Route decoder failures to
// the stream's error listeners instead of throwing from an unobserved callback.
export function socketDecoder<T>(
  endpoint: string,
  expected: string,
  decode: (raw: ArrayBufferView) => T,
  onValue: (value: T) => void,
  onError: (error: ResponseDecodeError) => void,
): (raw: ArrayBufferView) => void {
  return (raw) => {
    let value: T
    try {
      value = decode(raw)
    } catch (cause) {
      onError(new ResponseDecodeError(endpoint, expected, cause))
      return
    }
    onValue(value)
  }
}
