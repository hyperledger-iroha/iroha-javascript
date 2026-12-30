import { assertEquals, assertThrows } from '@std/assert'
import { Decimal } from './decimal.ts'

Deno.test('Decimal keeps the original scale and exact value across text, fields and JSON', () => {
  for (
    const [text, mantissa, scale] of [
      ['0', 0n, 0n],
      ['0.000', 0n, 3n],
      ['0.0000000000000000000000000001', 1n, 28n],
      ['19.04', 1904n, 2n],
      ['9007199254740993.10', 900719925474099310n, 2n],
      ['79228162514264337593543950335', (1n << 96n) - 1n, 0n],
    ] as const
  ) {
    const value = Decimal.parse(text)
    assertEquals(value.mantissa, mantissa)
    assertEquals(value.scale, scale)
    assertEquals(value.isZero(), mantissa === 0n)
    assertEquals(new Decimal({ mantissa, scale }).toString(), text)
    assertEquals(JSON.stringify(value), JSON.stringify(text))
  }
  assertEquals(String(Decimal.parse('0001.20')), '1.20')
})

Deno.test('Decimal compares scaled values without rounding', () => {
  assertEquals(Decimal.parse('1').compare(Decimal.parse('1.000')), 0)
  assertEquals(Decimal.parse('0.100').compare(Decimal.parse('0.11')), -1)
  assertEquals(Decimal.parse('9007199254740993').compare(Decimal.parse('9007199254740992.0')), 1)
})

Deno.test('Decimal rejects ambiguous syntax and numbers passed from untyped JavaScript', () => {
  for (const text of ['', ' ', ' 1', '1 ', '-1', '+1', '.1', '1.', '1e2', '1_000', '1,25', 'NaN', 'Infinity']) {
    assertThrows(() => Decimal.parse(text), TypeError)
  }
  // @ts-expect-error JavaScript callers can pass binary floating-point values.
  assertThrows(() => Decimal.parse(1.25), TypeError)
  // @ts-expect-error Both decoded fields must be bigint.
  assertThrows(() => new Decimal({ mantissa: 123, scale: 2n }), TypeError)
})

Deno.test('Decimal rejects out-of-range fields instead of rounding or truncating', () => {
  assertThrows(() => Decimal.parse('79228162514264337593543950336'), RangeError)
  assertThrows(() => Decimal.parse('9'.repeat(1000)), RangeError)
  assertThrows(() => Decimal.parse('0.' + '0'.repeat(29)), RangeError)
  assertThrows(() => new Decimal({ mantissa: -1n, scale: 0n }), RangeError)
  assertThrows(() => new Decimal({ mantissa: 1n << 96n, scale: 0n }), RangeError)
  assertThrows(() => new Decimal({ mantissa: 1n, scale: -1n }), RangeError)
})
