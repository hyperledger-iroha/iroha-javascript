/** Receives the values of one event. {@linkcode Emitter#emit} waits for a returned promise. */
export type Listener<T> = (value: T) => unknown

/** The next value of an event, see {@linkcode Emitter#once}. */
export interface NextEvent<T> extends Promise<T> {
  /** Stop waiting. The promise then stays pending. */
  off: () => void
}

/**
 * Typed event emitter behind the WebSocket streams.
 *
 * `EventMap` maps each event name to the type of its value.
 *
 * @example
 * ```ts
 * import { assertEquals } from '@std/assert'
 * import { Emitter } from '@iroha/client'
 *
 * const ee = new Emitter<{ block: number }>()
 * const seen: number[] = []
 * const off = ee.on('block', (height) => seen.push(height))
 *
 * await ee.emit('block', 1)
 * off()
 * await ee.emit('block', 2)
 *
 * assertEquals(seen, [1])
 * ```
 */
export class Emitter<EventMap> {
  readonly #listeners: Map<keyof EventMap, Set<Listener<any>>> = new Map()

  /**
   * Call `listener` with every following value of `event`.
   *
   * Adding the same function to the same event again has no effect.
   *
   * @returns a function that removes the listener
   */
  public on<K extends keyof EventMap>(event: K, listener: Listener<EventMap[K]>): () => void {
    let listeners = this.#listeners.get(event)
    if (!listeners) this.#listeners.set(event, listeners = new Set())
    listeners.add(listener)
    return () => this.off(event, listener)
  }

  /** Remove a listener added with {@linkcode Emitter#on}. */
  public off<K extends keyof EventMap>(event: K, listener: Listener<EventMap[K]>): void {
    this.#listeners.get(event)?.delete(listener)
  }

  /** Wait for the next value of `event`. */
  public once<K extends keyof EventMap>(event: K): NextEvent<EventMap[K]> {
    let off!: () => void
    const next = new Promise<EventMap[K]>((resolve) => {
      off = this.on(event, (value) => {
        off()
        resolve(value)
      })
    })
    return Object.assign(next, { off })
  }

  /**
   * Pass `value` to the listeners that `event` has at the time of the call.
   *
   * Listeners run after the current synchronous code. One that is removed before then is skipped.
   *
   * @returns a promise that resolves when all listeners finish and rejects if any of them fails
   */
  public async emit<K extends keyof EventMap>(event: K, value: EventMap[K]): Promise<void> {
    const listeners = this.#listeners.get(event)
    if (!listeners) return
    const current = [...listeners]
    await Promise.resolve()
    await Promise.all(current.map(async (listener) => {
      if (listeners.has(listener)) await listener(value)
    }))
  }

  /** Count the listeners of `event`, or of all events if it is omitted. */
  public listenerCount(event?: keyof EventMap): number {
    if (event !== undefined) return this.#listeners.get(event)?.size ?? 0
    let count = 0
    for (const listeners of this.#listeners.values()) count += listeners.size
    return count
  }
}
