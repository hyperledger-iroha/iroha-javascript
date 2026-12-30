import { assertEquals, assertRejects, assertStrictEquals } from '@std/assert'
import { describe, test } from '@std/testing/bdd'
import { Emitter } from './emitter.ts'

interface Events {
  block: number
  close: string
}

describe('Emitter', () => {
  test('passes each value to the listeners of that event only', async () => {
    const ee = new Emitter<Events>()
    const seen: unknown[] = []
    ee.on('block', (value) => seen.push(['first', value]))
    ee.on('block', (value) => seen.push(['second', value]))
    ee.on('close', (value) => seen.push(['close', value]))
    await ee.emit('block', 1)
    await ee.emit('close', 'bye')
    assertEquals(seen, [['first', 1], ['second', 1], ['close', 'bye']])
  })

  test('runs listeners after the code that emits', async () => {
    const ee = new Emitter<Events>()
    const order: string[] = []
    ee.on('block', () => order.push('listener'))
    const emitted = ee.emit('block', 1)
    order.push('emitter')
    await emitted
    assertEquals(order, ['emitter', 'listener'])
  })

  test('skips listeners added after the value or removed before delivery', async () => {
    const ee = new Emitter<Events>()
    const seen: string[] = []
    const off = ee.on('block', () => seen.push('removed'))
    ee.on('block', () => seen.push('kept'))
    const emitted = ee.emit('block', 1)
    off()
    ee.on('block', () => seen.push('late'))
    await emitted
    assertEquals(seen, ['kept'])
  })

  test('adds the same listener once and tolerates repeated removal', async () => {
    const ee = new Emitter<Events>()
    let calls = 0
    const listener = () => calls++
    const off = ee.on('block', listener)
    ee.on('block', listener)
    assertEquals(ee.listenerCount('block'), 1)
    await ee.emit('block', 1)
    assertEquals(calls, 1)
    off()
    off()
    ee.off('close', listener)
    assertEquals(ee.listenerCount(), 0)
  })

  test('once takes the first value and releases its listener', async () => {
    const ee = new Emitter<Events>()
    const next = ee.once('block')
    const values = Promise.all([ee.emit('block', 1), ee.emit('block', 2)])
    assertEquals(await next, 1)
    await values
    assertEquals(ee.listenerCount(), 0)
  })

  test('once can be cancelled', async () => {
    const ee = new Emitter<Events>()
    const next = ee.once('block')
    next.off()
    assertEquals(ee.listenerCount(), 0)
    await ee.emit('block', 1)
    assertEquals(await Promise.race([next, Promise.resolve('pending')]), 'pending')
  })

  test('emit waits for asynchronous listeners', async () => {
    const ee = new Emitter<Events>()
    let done = false
    ee.on('block', async () => {
      await Promise.resolve()
      await Promise.resolve()
      done = true
    })
    await ee.emit('block', 1)
    assertEquals(done, true)
  })

  test('a failing listener rejects emit and does not prevent the others from running', async () => {
    const ee = new Emitter<Events>()
    const cause = new Error('listener failed')
    let calls = 0
    ee.on('block', () => {
      throw cause
    })
    ee.on('block', () => calls++)
    assertStrictEquals(await assertRejects(() => ee.emit('block', 1)), cause)
    assertEquals(calls, 1)
  })

  test('counts listeners per event and in total', () => {
    const ee = new Emitter<Events>()
    assertEquals(ee.listenerCount('block'), 0)
    ee.on('block', () => {})
    ee.on('close', () => {})
    assertEquals(ee.listenerCount('block'), 1)
    assertEquals(ee.listenerCount(), 2)
  })
})
