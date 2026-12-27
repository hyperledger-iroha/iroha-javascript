import type Emittery from 'emittery'
import * as dm from '@iroha/core/data-model'
import { getCodec } from '@iroha/core'
import { ENDPOINT_BLOCKS_STREAM, ENDPOINT_EVENTS } from './const.ts'
import type { SocketEmitMapBase } from './util.ts'
import { lazyBlocks, setupWebSocket } from './util.ts'
import { type IsomorphicWebSocketAdapter, nativeWS } from './web-socket/mod.ts'
import { socketDecoder } from './decode.ts'

/**
 * Lower-level client
 */
export class WebSocketAPI {
  public readonly toriiBaseURL: URL
  public readonly adapter: IsomorphicWebSocketAdapter

  /**
   * Create an instance.
   * @param toriiBaseURL Torii base URL
   * @param adapter A custom WebSocket adapter. Uses native by default.
   * See the {@linkcode [web-socket]} module for more details.
   */
  public constructor(toriiBaseURL: URL, adapter?: IsomorphicWebSocketAdapter) {
    this.toriiBaseURL = toriiBaseURL
    this.adapter = adapter ?? nativeWS
  }

  // TODO: refine the API with async generator; document, provide code sample
  // TODO: provide dispose symbol
  public async blocksStream(params?: SetupBlocksStreamParams): Promise<SetupBlocksStreamReturn> {
    const {
      ee,
      send: sendRaw,
      isClosed,
      close,
      accepted,
    } = setupWebSocket<BlocksStreamEmitteryMap>({
      baseURL: this.toriiBaseURL,
      endpoint: ENDPOINT_BLOCKS_STREAM,
      adapter: this.adapter,
    })

    ee.on('open', () => {
      sendRaw(
        getCodec(dm.BlockStreamMessage).encode(
          dm.BlockStreamMessage.Subscribe({
            height: params?.fromBlockHeight?.map(BigInt) ?? new dm.NonZero(1n),
          }),
        ).buffer,
      )
    })

    ee.on(
      'message',
      socketDecoder(
        ENDPOINT_BLOCKS_STREAM,
        'BlockStreamMessage',
        (raw) => {
          const block = getCodec(dm.BlockStreamMessage).decode(raw)
          if (block.kind !== 'Block') throw new TypeError(`Expected a block, got BlockStreamMessage::${block.kind}`)
          return block.value
        },
        (block) => ee.emit('block', block),
        (error) => ee.emit('error', error),
      ),
    )

    await accepted()

    const stream = lazyBlocks(
      ee,
      isClosed,
      () => sendRaw(getCodec(dm.BlockStreamMessage).encode(dm.BlockStreamMessage.Next).buffer),
    )

    return {
      stream,
      ee:
        // Emittery typing bug
        ee as unknown as Emittery<BlocksStreamEmitteryMap>,
      stop: close,
      isClosed,
    }
  }

  public async events(params?: SetupEventsParams): Promise<SetupEventsReturn> {
    if (params?.connectAbort?.aborted) throw new Error('Aborted')
    const {
      ee,
      isClosed,
      close,
      accepted,
      send: sendRaw,
    } = setupWebSocket<EventsEmitteryMap>({
      baseURL: this.toriiBaseURL,
      endpoint: ENDPOINT_EVENTS,
      adapter: this.adapter,
    })

    ee.on('open', () => {
      if (params?.connectAbort?.aborted) return
      sendRaw(getCodec(dm.EventSubscriptionRequest).encode({ filters: params?.filters ?? [] }).buffer)
    })

    ee.on(
      'message',
      socketDecoder(
        ENDPOINT_EVENTS,
        'EventBox',
        (raw) => getCodec(dm.EventBox).decode(raw),
        (event) => ee.emit('event', event),
        (error) => ee.emit('error', error),
      ),
    )

    await accepted(params?.connectAbort)

    return {
      stop: close,
      ee:
        // Emittery typing bug :<
        ee as any,
      isClosed,
    }
  }
}

export interface SetupBlocksStreamParams {
  fromBlockHeight?: dm.NonZero<number | bigint>
}

export interface BlocksStreamEmitteryMap extends SocketEmitMapBase {
  block: dm.SignedBlock
}

export interface SetupBlocksStreamReturn {
  stream: AsyncGenerator<dm.SignedBlock>
  stop: () => Promise<void>
  isClosed: () => boolean
  ee: Emittery<BlocksStreamEmitteryMap>
}

export interface EventsEmitteryMap extends SocketEmitMapBase {
  event: dm.EventBox
}

export interface SetupEventsParams {
  filters?: dm.EventFilterBox[]
  /** Cancel the connection attempt. Use `stop()` to close an established stream. */
  connectAbort?: AbortSignal
}

export interface SetupEventsReturn {
  stop: () => Promise<void>
  isClosed: () => boolean
  ee: Emittery<EventsEmitteryMap>
}
